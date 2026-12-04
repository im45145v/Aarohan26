import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { College } from "@/models/College";
import { Counter } from "@/models/Counter";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";

vi.mock("server-only", () => ({}));
import {
  changeStaffRole, createCompRegistration, exportStaffCsv, getStaffRegistration,
  getStaffTeam, listCollegeApprovalQueue, listCollegeFixtures, listCollegeSchedule,
  listStaffRegistrations, listStaffTeams,
} from "./staff";
import { decideCollegeApproval } from "./registration";

const uri = process.env.MONGO_TEST_URI;

describe.runIf(Boolean(uri))("staff role and approval transactions", () => {
  const database = `aarohan_staff_test_${randomUUID().replaceAll("-", "")}`;
  let collegeId: mongoose.Types.ObjectId;
  const adminId = new mongoose.Types.ObjectId();
  const managerId = new mongoose.Types.ObjectId();
  const admin = { id: String(adminId), roles: [{ role: "admin" as const }] };

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    await connectDb();
    await Promise.all([
      AuditLog.init(),
      College.init(),
      Counter.init(),
      Event.init(),
      Fixture.init(),
      Registration.init(),
      Team.init(),
      User.init(),
    ]);
    const [college] = await College.create([
      { name: "Test College", shortName: "TC", slug: "test-college", city: "Test City" },
    ]);
    collegeId = college._id;
    await User.create([
      {
        _id: adminId,
        email: "admin@example.test",
        name: "Admin",
        roles: [{ role: "admin" }],
      },
      { _id: managerId, email: "manager@example.test", name: "Manager", roles: [] },
    ]);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  it("limits POC fixtures to their granted college and published events", async () => {
    const otherCollege = new mongoose.Types.ObjectId();
    const thirdCollege = new mongoose.Types.ObjectId();
    const baseEvent = {
      sportId: new mongoose.Types.ObjectId(), category: "mixed", participation: "solo",
      feePaise: 0, feeUnit: "per_person", capacity: 10,
      regOpenAt: new Date(Date.now() - 60_000), regCloseAt: new Date(Date.now() + 60_000),
      rules: "Test rules",
      slots: [{ start: new Date(Date.now() + 60_000), end: new Date(Date.now() + 120_000), venueId: new mongoose.Types.ObjectId() }],
    };
    const [published, draft] = await Event.create([
      { ...baseEvent, title: "Published fixture event", slug: "poc-published-fixture", status: "open" },
      { ...baseEvent, title: "Draft fixture event", slug: "poc-draft-fixture", status: "draft" },
    ]);
    await Fixture.create([
      { eventId: published._id, round: 1, matchNo: 1, sides: [{ label: "Ours", collegeId }, { label: "Other", collegeId: otherCollege }] },
      { eventId: published._id, round: 1, matchNo: 2, sides: [{ label: "Other", collegeId: otherCollege }, { label: "Third", collegeId: thirdCollege }] },
      { eventId: draft._id, round: 1, matchNo: 1, sides: [{ label: "Ours", collegeId }, { label: "Other", collegeId: otherCollege }] },
    ]);
    const actor = { id: String(managerId), roles: [{ role: "college_poc" as const, collegeId: String(collegeId) }] };
    const rows = await listCollegeFixtures(actor);
    expect(rows).toHaveLength(1);
    expect(rows[0].event).toBe("Published fixture event");
    expect(rows[0].sides.map((side) => side.ownCollege)).toEqual([true, false]);
    await expect(listCollegeFixtures({ id: String(managerId), roles: [{ role: "participant" }] })).rejects.toMatchObject({ status: 403 });
  });

  it("isolates registration lists, details and exports to a POC's granted college", async () => {
    const otherCollege = await College.create({
      name: "Other college", shortName: "OC", slug: `other-${randomUUID()}`, city: "Test City",
    });
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Isolation event", slug: `isolation-${randomUUID()}`,
      category: "mixed", participation: "solo", feePaise: 0, feeUnit: "per_person", capacity: 10,
      regOpenAt: new Date(Date.now() - 60_000), regCloseAt: new Date(Date.now() + 60_000),
      rules: "Test rules", status: "open", slots: [],
    });
    const [own, other] = await User.create([
      { email: `${randomUUID()}@example.test`, name: "Own participant", collegeId },
      { email: `${randomUUID()}@example.test`, name: "Other participant", collegeId: otherCollege._id },
    ]);
    const [ownRegistration, otherRegistration] = await Registration.create([
      { userId: own._id, eventId: event._id, collegeId, status: "confirmed" },
      { userId: other._id, eventId: event._id, collegeId: otherCollege._id, status: "confirmed" },
    ]);
    const poc = { id: String(managerId), roles: [{ role: "college_poc" as const, collegeId }] };
    const list = await listStaffRegistrations(poc, { eventId: String(event._id) });
    expect(list.rows.map((row) => row.id)).toEqual([String(ownRegistration._id)]);
    expect((await getStaffRegistration(poc, String(ownRegistration._id))).user?.name).toBe("Own participant");
    await expect(getStaffRegistration(poc, String(otherRegistration._id))).rejects.toMatchObject({ status: 403 });
    await expect(listStaffRegistrations(poc, { collegeId: String(otherCollege._id) })).rejects.toMatchObject({ status: 403 });
    const exported = await exportStaffCsv(poc, { eventId: String(event._id) });
    expect(exported.csv).toContain("Own participant");
    expect(exported.csv).not.toContain("Other participant");
    await expect(exportStaffCsv(poc, { collegeId: String(otherCollege._id) })).rejects.toMatchObject({ status: 403 });
  });

  it("isolates team details, approval queues and schedules between colleges", async () => {
    const otherCollege = new mongoose.Types.ObjectId();
    const venueId = new mongoose.Types.ObjectId();
    const suffix = randomUUID();
    const base = {
      sportId: new mongoose.Types.ObjectId(), category: "mixed", participation: "team",
      teamMin: 1, teamMax: 3, feePaise: 0, feeUnit: "per_person", capacity: 10,
      regOpenAt: new Date(Date.now() - 60_000), regCloseAt: new Date(Date.now() + 60_000),
      rules: "Test rules", status: "open", collegeApproval: true,
      slots: [{ start: new Date(Date.now() + 60_000), end: new Date(Date.now() + 120_000), venueId }],
    };
    const [ownEvent, otherEvent] = await Event.create([
      { ...base, title: `Own ${suffix}`, slug: `own-${suffix}` },
      { ...base, title: `Other ${suffix}`, slug: `other-${suffix}` },
    ]);
    const [own, other] = await User.create([
      { email: `${randomUUID()}@example.test`, name: "Own member", collegeId },
      { email: `${randomUUID()}@example.test`, name: "Other member", collegeId: otherCollege },
    ]);
    const [ownTeam, otherTeam] = await Team.create([
      { eventId: ownEvent._id, collegeId, name: `Own team ${suffix}`, captainId: own._id,
        inviteCode: randomUUID(), members: [{ userId: own._id, status: "joined" }],
        status: "submitted", collegeApproval: { status: "pending" } },
      { eventId: otherEvent._id, collegeId: otherCollege, name: `Other team ${suffix}`, captainId: other._id,
        inviteCode: randomUUID(), members: [{ userId: other._id, status: "joined" }],
        status: "submitted", collegeApproval: { status: "pending" } },
    ]);
    await Registration.create([
      { userId: own._id, eventId: ownEvent._id, collegeId, teamId: ownTeam._id, status: "confirmed" },
      { userId: other._id, eventId: otherEvent._id, collegeId: otherCollege, teamId: otherTeam._id, status: "confirmed" },
    ]);
    const poc = { id: String(managerId), roles: [{ role: "college_poc" as const, collegeId }] };
    const rows = await listStaffTeams(poc, { q: suffix });
    expect(rows.rows.map((row) => row.id)).toEqual([String(ownTeam._id)]);
    expect((await getStaffTeam(poc, String(ownTeam._id))).id).toBe(String(ownTeam._id));
    await expect(getStaffTeam(poc, String(otherTeam._id))).rejects.toMatchObject({ status: 403 });
    const queue = await listCollegeApprovalQueue(poc);
    expect(queue.map((row) => row.id)).toContain(String(ownTeam._id));
    expect(queue.map((row) => row.id)).not.toContain(String(otherTeam._id));
    const schedule = await listCollegeSchedule(poc);
    expect(schedule.map((row) => row.event)).toContain(ownEvent.title);
    expect(schedule.map((row) => row.event)).not.toContain(otherEvent.title);
  });

  it("audits scoped role grants and prevents removing the only active admin", async () => {
    const [event] = await Event.create([
      {
        sportId: new mongoose.Types.ObjectId(),
        title: "Test event",
        slug: "test-event",
        category: "mixed",
        participation: "solo",
        feePaise: 0,
        feeUnit: "per_person",
        capacity: 10,
        regOpenAt: new Date(Date.now() - 60_000),
        regCloseAt: new Date(Date.now() + 60_000),
        status: "open",
        rules: "Test rules",
        slots: [
          {
            start: new Date(Date.now() + 60_000),
            end: new Date(Date.now() + 120_000),
            venueId: new mongoose.Types.ObjectId(),
          },
        ],
      },
    ]);
    await changeStaffRole(admin, {
      operation: "grant",
      userId: String(managerId),
      role: "event_manager",
      eventIds: [String(event._id)],
    });
    const manager = await User.findById(managerId).lean();
    expect(manager?.roles).toHaveLength(1);
    expect(String(manager?.roles[0]?.eventIds[0])).toBe(String(event._id));
    const grantAudit = await AuditLog.findOne({
      action: "role:grant",
      entityId: managerId,
    }).lean();
    expect(String(grantAudit?.actorId)).toBe(String(adminId));
    expect(grantAudit?.before).toEqual([]);
    await expect(
      changeStaffRole(admin, {
        operation: "revoke",
        userId: String(adminId),
        role: "admin",
      }),
    ).rejects.toThrow("last active admin");
    expect((await User.findById(adminId).lean())?.roles[0]?.role).toBe("admin");
  }, 30_000);

  it("refuses POC approval when the event approval toggle is off", async () => {
    const [event] = await Event.create([
      {
        sportId: new mongoose.Types.ObjectId(),
        title: "No approval event",
        slug: "no-approval-event",
        category: "mixed",
        participation: "team",
        teamMin: 2,
        teamMax: 3,
        feePaise: 0,
        feeUnit: "per_person",
        capacity: 10,
        regOpenAt: new Date(Date.now() - 60_000),
        regCloseAt: new Date(Date.now() + 60_000),
        status: "open",
        collegeApproval: false,
        rules: "Test rules",
        slots: [
          {
            start: new Date(Date.now() + 60_000),
            end: new Date(Date.now() + 120_000),
            venueId: new mongoose.Types.ObjectId(),
          },
        ],
      },
    ]);
    const [captain] = await User.create([
      {
        email: "captain@example.test",
        name: "Captain",
        collegeId,
        roles: [],
      },
    ]);
    const team = await Team.create({
      eventId: event._id,
      collegeId,
      name: "Test team",
      captainId: captain._id,
      inviteCode: randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase(),
      members: [{ userId: captain._id, status: "joined" }],
      status: "submitted",
      lockedAt: new Date(),
      collegeApproval: { status: "pending" },
    });
    const poc = {
      id: String(managerId),
      roles: [{ role: "college_poc" as const, collegeId }],
    };
    await expect(
      decideCollegeApproval(poc, "team", String(team._id), { decision: "approve" }),
    ).rejects.toMatchObject({ status: 403 });
  }, 30_000);

  it("creates and audits a confirmed solo comp registration without trusting the client for price", async () => {
    const [event] = await Event.create([{
      sportId: new mongoose.Types.ObjectId(),
      title: "Comp event",
      slug: `comp-${randomUUID()}`,
      category: "mixed",
      participation: "solo",
      feePaise: 99000,
      feeUnit: "per_person",
      capacity: 1,
      confirmedCount: 0,
      heldCount: 0,
      regOpenAt: new Date(Date.now() - 60_000),
      regCloseAt: new Date(Date.now() + 60_000),
      status: "open",
      rules: "Test rules",
      slots: [{
        start: new Date(Date.now() + 60_000),
        end: new Date(Date.now() + 120_000),
        venueId: new mongoose.Types.ObjectId(),
      }],
    }]);
    const [participant] = await User.create([{
      email: `comp-${randomUUID()}@example.test`,
      name: "Comp participant",
      collegeId,
    }]);
    const result = await createCompRegistration(admin, {
      eventId: String(event._id),
      email: participant.email,
      reason: "Organiser-approved accessibility waiver",
    });
    const registration = await Registration.findById(result.registrationId).select("+qrToken").lean();
    expect(registration?.source).toBe("comp");
    expect(registration?.status).toBe("confirmed");
    expect(registration?.qrToken).toBeTruthy();
    expect(await Event.findById(event._id).select("confirmedCount").lean()).toMatchObject({ confirmedCount: 1 });
    expect(await AuditLog.exists({ action: "registration.comp", entityId: registration?._id })).toBeTruthy();
  }, 30_000);

  it("adds a team comp to a confirmed same-college team without changing event capacity", async () => {
    const [event] = await Event.create([{
      sportId: new mongoose.Types.ObjectId(),
      title: "Team comp event",
      slug: `team-comp-${randomUUID()}`,
      category: "mixed",
      participation: "team",
      teamMin: 2,
      teamMax: 2,
      feePaise: 99000,
      feeUnit: "per_team",
      capacity: 4,
      confirmedCount: 1,
      heldCount: 0,
      regOpenAt: new Date(Date.now() - 60_000),
      regCloseAt: new Date(Date.now() + 60_000),
      status: "open",
      rules: "Test rules",
      slots: [{
        start: new Date(Date.now() + 60_000),
        end: new Date(Date.now() + 120_000),
        venueId: new mongoose.Types.ObjectId(),
      }],
    }]);
    const [captain, participant, overflow] = await User.create([
      { email: `captain-${randomUUID()}@example.test`, name: "Captain", collegeId },
      { email: `team-comp-${randomUUID()}@example.test`, name: "Comp participant", collegeId },
      { email: `team-overflow-${randomUUID()}@example.test`, name: "Overflow participant", collegeId },
    ]);
    const [team] = await Team.create([{
      eventId: event._id,
      collegeId,
      name: "Confirmed comp team",
      captainId: captain._id,
      inviteCode: randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase(),
      members: [{ userId: captain._id, status: "joined" }],
      status: "confirmed",
      lockedAt: new Date(),
      collegeApproval: { status: "not_required" },
    }]);
    const result = await createCompRegistration(admin, {
      eventId: String(event._id),
      teamId: String(team._id),
      email: participant.email,
      collegeId: "",
      reason: "Organiser-approved accessibility waiver",
    });
    const registration = await Registration.findById(result.registrationId).lean();
    expect(String(registration?.teamId)).toBe(String(team._id));
    expect((await Team.findById(team._id).lean())?.members).toHaveLength(2);
    expect((await Event.findById(event._id).select("confirmedCount").lean())?.confirmedCount).toBe(1);
    await expect(createCompRegistration(admin, {
      eventId: String(event._id),
      teamId: String(team._id),
      email: overflow.email,
      reason: "Organiser-approved accessibility waiver",
    })).rejects.toMatchObject({ status: 409 });
  }, 30_000);
});
