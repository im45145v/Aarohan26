import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Notification } from "@/models/Notification";
import { Registration } from "@/models/Registration";
import { Result } from "@/models/Result";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { Venue } from "@/models/Venue";

vi.mock("server-only", () => ({}));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/messaging", () => ({ publishRealtime: vi.fn(), publishScoreUpdate: vi.fn() }));

import { currentUser } from "@/server/current-user";
import { getHomeScores } from "@/server/home-scores";
import { POST as generate } from "./generate/route";
import { POST as updateScore } from "./route";
import { POST as saveResults } from "../results/route";
import { POST as schedule } from "./schedule/route";
import { POST as swapSides } from "./sides/route";
import { GET as personalRegistrations } from "../../me/registrations/route";

const uri = process.env.MONGO_TEST_URI;
const request = (body: unknown) => new Request("https://app.example/api/staff/fixtures", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe.runIf(Boolean(uri))("fixture and result transactions", () => {
  const database = `aarohan_fixtures_test_${randomUUID().replaceAll("-", "")}`;
  const actorId = new mongoose.Types.ObjectId();
  let eventId: string;
  let teams: { id: string; collegeId: string }[];

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    await connectDb();
    await Promise.all([AuditLog.init(), Event.init(), Fixture.init(), Notification.init(), Registration.init(), Result.init(), Team.init(), User.init(), Venue.init()]);
    vi.mocked(currentUser).mockResolvedValue({ id: String(actorId), roles: [{ role: "admin" }] });
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Test bracket", slug: "test-bracket",
      category: "mixed", participation: "team", feePaise: 0, feeUnit: "per_team",
      capacity: 10, regOpenAt: new Date(Date.now() - 60_000),
      regCloseAt: new Date(Date.now() + 60_000), status: "open", rules: "Test rules",
      slots: [{ start: new Date(Date.now() + 60_000), end: new Date(Date.now() + 120_000), venueId: new mongoose.Types.ObjectId() }],
    });
    eventId = String(event._id);
    const created = await Team.create(Array.from({ length: 6 }, (_, index) => ({
      eventId: event._id, collegeId: new mongoose.Types.ObjectId(), name: `Team ${index + 1}`,
      captainId: actorId, inviteCode: `test-${index}`, status: "confirmed",
    })));
    teams = created.map((team: { _id: mongoose.Types.ObjectId; collegeId: mongoose.Types.ObjectId }) =>
      ({ id: String(team._id), collegeId: String(team.collegeId) }));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  it("generates six seeded teams with byes and atomically advances a winner", async () => {
    const generated = await generate(request({ eventId, format: "elimination", seedIds: teams.map((team) => team.id) }));
    expect(generated.status).toBe(201);
    const first = await Fixture.find({ eventId, round: 1 }).sort({ matchNo: 1 }).lean();
    expect(first.map((fixture) => fixture.sides.map((side: { label: string }) => side.label))).toEqual([
      ["Team 1", "TBD"], ["Team 4", "Team 5"], ["Team 2", "TBD"], ["Team 3", "Team 6"],
    ]);
    const swap = {
      eventId, first: { fixtureId: String(first[0]._id), side: 0 },
      second: { fixtureId: String(first[1]._id), side: 0 },
    };
    vi.mocked(currentUser).mockResolvedValue({ id: String(actorId), roles: [{ role: "participant" }] });
    expect((await swapSides(request(swap))).status).toBe(403);
    vi.mocked(currentUser).mockResolvedValue({ id: String(actorId), roles: [{ role: "admin" }] });
    expect((await swapSides(request(swap))).status).toBe(200);
    expect((await Fixture.findById(first[0]._id).lean())?.sides[0].label).toBe("Team 4");
    expect((await Fixture.findOne({ eventId, round: 2, matchNo: 1 }).lean())?.sides[0].label).toBe("Team 4");
    expect((await swapSides(request(swap))).status).toBe(200);
    expect((await Fixture.findOne({ eventId, round: 2, matchNo: 1 }).lean())?.sides[0].label).toBe("Team 1");
    expect((await updateScore(request({ eventId, round: 1, matchNo: 2, status: "live", scores: [0, 0] }))).status).toBe(200);
    const update = { eventId, round: 1, matchNo: 2, status: "completed", scores: [1, 2], winnerSide: 1 };
    const responses = await Promise.all([updateScore(request(update)), updateScore(request(update))]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const next = await Fixture.findOne({ eventId, round: 2, matchNo: 1 }).lean();
    expect(next?.sides.map((side: { label: string }) => side.label)).toEqual(["Team 1", "Team 5"]);
    expect(await AuditLog.countDocuments({ action: "fixture.score" })).toBe(2);
    expect((await swapSides(request(swap))).status).toBe(409);
    expect((await generate(request({ eventId, format: "elimination", seedIds: teams.map((team) => team.id) }))).status).toBe(409);
  });

  it("allows only one concurrent fixture generation", async () => {
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Concurrent bracket", slug: "concurrent-bracket",
      category: "mixed", participation: "team", feePaise: 0, feeUnit: "per_team",
      capacity: 4, regOpenAt: new Date(Date.now() - 60_000),
      regCloseAt: new Date(Date.now() + 60_000), status: "open", rules: "Test rules",
      slots: [{ start: new Date(Date.now() + 60_000), end: new Date(Date.now() + 120_000), venueId: new mongoose.Types.ObjectId() }],
    });

    const entrants = await Team.create(Array.from({ length: 4 }, (_, index) => ({
      eventId: event._id, collegeId: new mongoose.Types.ObjectId(), name: `Concurrent ${index}`,
      captainId: actorId, inviteCode: `concurrent-${index}`, status: "confirmed",
    })));
    const input = {
      eventId: String(event._id), format: "round-robin",
      seedIds: entrants.map((team: { _id: mongoose.Types.ObjectId }) => String(team._id)),
    };
    const responses = await Promise.all([generate(request(input)), generate(request(input))]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await Fixture.countDocuments({ eventId: event._id })).toBe(6);
    const matches = await Fixture.find({ eventId: event._id }).sort({ matchNo: 1 }).lean();
    const swap = {
      eventId: String(event._id), first: { fixtureId: String(matches[0]._id), side: 0 },
      second: { fixtureId: String(matches[1]._id), side: 1 },
    };
    expect((await swapSides(request(swap))).status).toBe(409);
    swap.second.fixtureId = swap.first.fixtureId;
    expect((await swapSides(request(swap))).status).toBe(200);
    const reversed = await Fixture.findById(matches[0]._id).lean();
    expect(reversed?.sides.map((side: { label: string }) => side.label)).toEqual(
      matches[0].sides.map((side: { label: string }) => side.label).reverse(),
    );
  });

  it("keeps a concurrent swap and score consistent with the advancing winner", async () => {
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Swap race", slug: "swap-race",
      category: "mixed", participation: "team", feePaise: 0, feeUnit: "per_team",
      capacity: 4, regOpenAt: new Date(Date.now() - 60_000),
      regCloseAt: new Date(Date.now() + 60_000), status: "open", rules: "Test rules",
    });
    const entrants = await Team.create(Array.from({ length: 4 }, (_, index) => ({
      eventId: event._id, collegeId: new mongoose.Types.ObjectId(), name: `Race ${index}`,
      captainId: actorId, inviteCode: `swap-race-${index}`, status: "confirmed",
    })));
    const raceEventId = String(event._id);
    expect((await generate(request({
      eventId: raceEventId, format: "elimination",
      seedIds: entrants.map((team: { _id: mongoose.Types.ObjectId }) => String(team._id)),
    }))).status).toBe(201);
    const first = await Fixture.find({ eventId: raceEventId, round: 1 }).sort({ matchNo: 1 }).lean();
    expect((await updateScore(request({ eventId: raceEventId, round: 1, matchNo: 1, status: "live", scores: [0, 0] }))).status).toBe(200);
    const [swapped, scored] = await Promise.all([
      swapSides(request({
        eventId: raceEventId, first: { fixtureId: String(first[0]._id), side: 0 },
        second: { fixtureId: String(first[1]._id), side: 0 },
      })),
      updateScore(request({ eventId: raceEventId, round: 1, matchNo: 1, status: "completed", scores: [1, 0], winnerSide: 0 })),
    ]);
    expect([200, 409]).toContain(swapped.status);
    expect(scored.status).toBe(200);
    const match = await Fixture.findById(first[0]._id).lean();
    const final = await Fixture.findOne({ eventId: raceEventId, round: 2 }).lean();
    expect(String(final?.sides[0].teamId)).toBe(String(match?.sides[0].teamId));
    const firstRound = await Fixture.find({ eventId: raceEventId, round: 1 }).lean();
    expect(new Set(firstRound.flatMap((fixture) => fixture.sides.map((side: { teamId: mongoose.Types.ObjectId }) => String(side.teamId)))).size).toBe(4);
  });

  it("notifies only the affected confirmed entrants when scheduling or postponing", async () => {
    const match = await Fixture.findOne({ eventId, round: 1, matchNo: 4 }).lean();
    expect(match).toBeTruthy();
    const venue = await Venue.create({ name: "Court", slug: "court", kind: "court" });
    const users = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
    await Registration.create([
      { userId: users[0], eventId, collegeId: teams[2].collegeId, teamId: teams[2].id, status: "confirmed" },
      { userId: users[1], eventId, collegeId: teams[5].collegeId, teamId: teams[5].id, status: "confirmed" },
      { userId: users[2], eventId, collegeId: teams[0].collegeId, teamId: teams[0].id, status: "confirmed" },
    ]);
    const input = {
      eventId, fixtureId: String(match!._id), status: "scheduled",
      start: "2026-12-01T10:00:00+05:30", venueId: String(venue._id),
    };
    expect((await schedule(request(input))).status).toBe(200);
    expect((await schedule(request(input))).status).toBe(200);
    const notifications = await Notification.find().sort({ userId: 1 }).lean();
    expect(notifications.map((row) => String(row.userId)).sort()).toEqual([String(users[0]), String(users[1])].sort());
    expect(notifications[0].body).toContain("Court");
    expect((await schedule(request({ eventId, fixtureId: input.fixtureId, status: "postponed" }))).status).toBe(200);
    expect(await Notification.countDocuments()).toBe(4);
    expect((await updateScore(request({ eventId, round: 1, matchNo: 4, status: "live", scores: [1, 0] }))).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "fixture.schedule" })).toBe(2);
  });

  it("validates team and college membership and updates results without duplicates", async () => {
    const placings = [
      { rank: 1, teamId: teams[0].id, collegeId: teams[0].collegeId },
      { rank: 3, teamId: teams[1].id, collegeId: teams[1].collegeId },
      { rank: 3, teamId: teams[2].id, collegeId: teams[2].collegeId },
    ];
    expect((await saveResults(request({ eventId, placings }))).status).toBe(200);
    expect((await saveResults(request({ eventId, placings }))).status).toBe(200);
    expect(await Result.countDocuments({ eventId })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "result.updated" })).toBe(2);
    const wrongCollege = [{ ...placings[0], collegeId: teams[1].collegeId }];
    expect((await saveResults(request({ eventId, placings: wrongCollege }))).status).toBe(400);
    expect((await Result.findOne({ eventId }).lean())?.placings).toHaveLength(3);
  });

  it("uses the POC grant, not the profile or a request parameter, for personal fixture filters", async () => {
    const user = await User.create({
      email: "fixture-poc@example.test", name: "Fixture POC", collegeId: teams[1].collegeId,
    });
    const registration = await Registration.create({
      userId: user._id, eventId, collegeId: teams[1].collegeId, teamId: teams[1].id, status: "confirmed",
    });
    vi.mocked(currentUser).mockResolvedValue({
      id: String(user._id), roles: [{ role: "college_poc", collegeId: teams[0].collegeId }],
    });
    try {
      const response = await personalRegistrations();
      const body = await response.json();
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(body.collegeIds).toEqual([teams[0].collegeId]);
      expect(body.registrationIds).toEqual([String(registration._id)]);
      expect(body.teamIds).toEqual([teams[1].id]);
    } finally {
      vi.mocked(currentUser).mockResolvedValue({ id: String(actorId), roles: [{ role: "admin" }] });
    }
  });

  it("shows confirmed entrants' fixtures and actual live and completed scores on Home", async () => {
    const pre = await getHomeScores("pre", [eventId], [
      { id: String(new mongoose.Types.ObjectId()), status: "confirmed", team: { id: teams[2].id } },
    ]);
    expect(pre.fixtures).toHaveLength(1);
    expect(pre.fixtures[0].sides).toEqual(["Team 3", "Team 6"]);
    expect((await getHomeScores("pre", [eventId], [])).fixtures).toHaveLength(0);
    expect((await updateScore(request({ eventId, round: 2, matchNo: 1, status: "live", scores: [3, 1] }))).status).toBe(200);
    const bye = await Fixture.findOne({ eventId, round: 1, matchNo: 1 }).lean();
    const unstarted = await Fixture.findOne({ eventId, round: 1, matchNo: 4 }).lean();
    const swap = {
      eventId, first: { fixtureId: String(bye!._id), side: 0 },
      second: { fixtureId: String(unstarted!._id), side: 0 },
    };
    expect((await swapSides(request(swap))).status).toBe(409);
    expect((await Fixture.findOne({ eventId, round: 2, matchNo: 1 }).lean())?.sides[0].label).toBe("Team 1");
    const live = await getHomeScores("live", [eventId], []);
    expect(live.fixtures).toHaveLength(1);
    expect(live.fixtures[0].scores).toEqual([3, 1]);
    expect(live.tally.map((row) => [row.gold, row.bronze])).toContainEqual([1, 0]);
    const post = await getHomeScores("post", [eventId], []);
    expect(post.fixtures).toHaveLength(1);
    expect(post.fixtures[0].scores).toEqual([1, 2]);
    expect(post.tally).toHaveLength(3);
  });
});
