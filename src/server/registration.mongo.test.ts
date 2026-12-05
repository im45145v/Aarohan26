import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { College } from "@/models/College";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";

vi.mock("server-only", () => ({}));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
import {
  createTeam,
  decideCollegeApproval,
  joinTeam,
  registerSolo,
  submitTeam,
} from "./registration";
import { currentUser } from "./current-user";
import { collegeApprovalRoute } from "./college-approval-route";
import { previewSelection, saveMissingDetails } from "@/app/(app)/events/registration-actions";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("registration transactions", () => {
  const database = `aarohan_registration_test_${randomUUID().replaceAll("-", "")}`;
  const college = new mongoose.Types.ObjectId();
  const otherCollege = new mongoose.Types.ObjectId();
  const participantDetails = { phone: "+919876543210", rollNumber: "A123", gender: "male" };
  const actor = (id: unknown) => ({ id: String(id), roles: [] });
  const openEvent = (overrides = {}) => ({
    sportId: new mongoose.Types.ObjectId(),
    title: "Test",
    slug: randomUUID(),
    category: "mixed",
    participation: "solo",
    feePaise: 0,
    feeUnit: "per_person",
    capacity: 5,
    regOpenAt: new Date(Date.now() - 60000),
    regCloseAt: new Date(Date.now() + 600000),
    status: "open",
    rules: "Play fairly",
    ...overrides,
  });
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    await connectDb();
    await Promise.all([College.init(), Registration.init(), Team.init(), User.init(), Event.init()]);
    await College.create([
      { _id: college, name: "IIM Ranchi", shortName: "IIM Ranchi", slug: "iim-ranchi", city: "Ranchi", registrationEnabled: true },
      { _id: otherCollege, name: "IIM BG", shortName: "IIM BG", slug: "iim-bg", city: "To be announced", registrationEnabled: true },
    ]);
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it("atomically confirms at most capacity under parallel requests", async () => {
    const event = await Event.create(openEvent());
    const users = await User.insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        email: `race-${i}@example.test`,
        name: `Player ${i}`,
        collegeId: college,
        ...participantDetails,
      })),
    );
    const results = await Promise.allSettled(
      users.map((user) => registerSolo(actor(user._id), String(event._id))),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(5);
    expect(await Registration.countDocuments({ eventId: event._id, status: "confirmed" })).toBe(5);
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(5);
  }, 30000);
  it("enforces roster size, college, duplicates and scoped approval", async () => {
    const event = await Event.create(
      openEvent({
        participation: "team",
        teamMin: 2,
        teamMax: 2,
        minWomen: 1,
        collegeApproval: true,
      }),
    );
    const users = await User.insertMany([
      { email: "captain@example.test", name: "Captain", collegeId: college, ...participantDetails },
      { email: "member@example.test", name: "Member", collegeId: college, ...participantDetails },
      { email: "other@example.test", name: "Other", collegeId: otherCollege, ...participantDetails },
      { email: "extra@example.test", name: "Extra", collegeId: college, ...participantDetails },
    ]);
    const team = await createTeam(actor(users[0]._id), String(event._id), "Test team");
    await expect(submitTeam(actor(users[0]._id), team.id)).rejects.toThrow("required size");
    await expect(joinTeam(actor(users[2]._id), team.inviteCode)).rejects.toThrow("same college");
    await joinTeam(actor(users[1]._id), team.inviteCode);
    await expect(joinTeam(actor(users[1]._id), team.inviteCode)).rejects.toThrow("already");
    await expect(joinTeam(actor(users[3]._id), team.inviteCode)).rejects.toThrow("full");
    await expect(submitTeam(actor(users[0]._id), team.id)).rejects.toThrow("at least 1 women");
    await User.updateOne({ _id: users[1]._id }, { $set: { gender: "female" } });
    expect((await submitTeam(actor(users[0]._id), team.id)).status).toBe(
      "pending_college_approval",
    );
    expect((await Team.findById(team.id).lean())?.sharePaise).toBe(0);
    const wrongPoc = {
      id: String(users[2]._id),
      roles: [{ role: "college_poc" as const, collegeId: otherCollege }],
    };
    await expect(
      decideCollegeApproval(wrongPoc, "team", team.id, { decision: "approve" }),
    ).rejects.toMatchObject({ status: 403 });
    vi.mocked(currentUser).mockResolvedValue(wrongPoc);
    const response = await collegeApprovalRoute(
      new Request(`http://localhost/api/teams/${team.id}/college-approval`, {
        method: "POST",
        body: JSON.stringify({ decision: "approve" }),
      }),
      team.id,
      "team",
    );
    expect(response.status).toBe(403);
    const memberRegistration = await Registration.findOne({ teamId: team.id }).lean();
    const registrationResponse = await collegeApprovalRoute(
      new Request(`http://localhost/api/registrations/${memberRegistration._id}/college-approval`, {
        method: "POST",
        body: JSON.stringify({ decision: "approve" }),
      }),
      String(memberRegistration._id),
      "registration",
    );
    expect(registrationResponse.status).toBe(403);
    const poc = {
      id: String(users[0]._id),
      roles: [{ role: "college_poc" as const, collegeId: college }],
    };
    await expect(
      decideCollegeApproval(poc, "team", team.id, { decision: "reject" }),
    ).rejects.toThrow();
    await decideCollegeApproval(poc, "team", team.id, {
      decision: "reject",
      note: "Fix the roster.",
    });
    expect((await Team.findById(team.id).lean())?.status).toBe("draft");
    expect((await submitTeam(actor(users[0]._id), team.id)).status).toBe(
      "pending_college_approval",
    );
    await decideCollegeApproval(poc, "team", team.id, { decision: "approve" });
    expect(await Registration.countDocuments({ teamId: team.id, status: "confirmed" })).toBe(2);
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(1);
  });
  it("keeps paid entries pending and never reserves capacity", async () => {
    const event = await Event.create(openEvent({ feePaise: 10000 }));
    const user = await User.create({
      email: "paid@example.test",
      name: "Player",
      collegeId: college,
      ...participantDetails,
    });
    const result = await registerSolo(actor(user._id), String(event._id));
    expect(result.status).toBe("pending_payment");
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(0);
    expect(
      (await Registration.findById(result.id).select("+qrToken").lean())?.qrToken,
    ).toBeUndefined();
  });
  it("returns the existing pending registration on a repeat submission", async () => {
    const event = await Event.create(openEvent({ feePaise: 10000 }));
    const user = await User.create({
      email: "repeat@example.test",
      name: "Player",
      collegeId: college,
      ...participantDetails,
    });
    const first = await registerSolo(actor(user._id), String(event._id));
    const second = await registerSolo(actor(user._id), String(event._id));
    expect(second).toEqual(first);
    expect(await Registration.countDocuments({ userId: user._id, eventId: event._id })).toBe(1);
  });
  it("rejects registration for a college disabled for new participants", async () => {
    const inactiveCollege = new mongoose.Types.ObjectId();
    await College.create({
      _id: inactiveCollege,
      name: "Legacy College",
      shortName: "Legacy",
      slug: "legacy-college",
      city: "To be announced",
      registrationEnabled: false,
    });
    const event = await Event.create(openEvent());
    const user = await User.create({
      email: "legacy-college@example.test",
      name: "Player",
      collegeId: inactiveCollege,
      ...participantDetails,
    });
    await expect(registerSolo(actor(user._id), String(event._id))).rejects.toMatchObject({
      message: "Choose one of the participating colleges.",
      missing: ["college"],
    });
  });
  it("calculates a paid team share in paise without reserving a place", async () => {
    const event = await Event.create(
      openEvent({
        participation: "team",
        teamMin: 2,
        teamMax: 3,
        feePaise: 101,
        feeUnit: "per_team",
        teamPayment: "split",
      }),
    );
    const users = await User.insertMany([
      { email: "split-captain@example.test", name: "Captain", collegeId: college, ...participantDetails },
      { email: "split-member@example.test", name: "Member", collegeId: college, ...participantDetails },
    ]);
    const team = await createTeam(actor(users[0]._id), String(event._id), "Split team");
    await joinTeam(actor(users[1]._id), team.inviteCode);
    expect((await submitTeam(actor(users[0]._id), team.id)).status).toBe("pending_payment");
    expect((await Team.findById(team.id).lean())?.sharePaise).toBe(51);
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(0);
  });
  it("limits simultaneous joins to the available roster positions", async () => {
    const event = await Event.create(openEvent({ participation: "team", teamMin: 2, teamMax: 3 }));
    const users = await User.insertMany(
      Array.from({ length: 9 }, (_, i) => ({
        email: `roster-${i}@example.test`,
        name: `Player ${i}`,
        collegeId: college,
        ...participantDetails,
      })),
    );
    const team = await createTeam(actor(users[0]._id), String(event._id), "Concurrent roster");
    const results = await Promise.allSettled(
      users.slice(1).map((user) => joinTeam(actor(user._id), team.inviteCode)),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect(
      (await Team.findById(team.id).lean())?.members.filter(
        (member: { status: string }) => member.status === "joined",
      ),
    ).toHaveLength(3);
    expect(await Registration.countDocuments({ teamId: team.id, status: "draft" })).toBe(3);
  }, 30000);
  it("confirms a free individual only after college approval and audits it", async () => {
    const event = await Event.create(openEvent({ collegeApproval: true }));
    const user = await User.create({
      email: "approval@example.test",
      name: "Player",
      collegeId: college,
      ...participantDetails,
    });
    const registration = await registerSolo(actor(user._id), String(event._id));
    expect(registration.status).toBe("pending_college_approval");
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(0);
    const poc = {
      id: String(user._id),
      roles: [{ role: "college_poc" as const, collegeId: college }],
    };
    await decideCollegeApproval(poc, "registration", registration.id, { decision: "approve" });
    const confirmed = await Registration.findById(registration.id).select("+qrToken").lean();
    expect(confirmed?.status).toBe("confirmed");
    expect(confirmed?.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(confirmed?.shortCode).toMatch(
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{3}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{3}$/,
    );
    await expect(
      decideCollegeApproval(poc, "registration", registration.id, { decision: "approve" }),
    ).rejects.toMatchObject({ status: 409 });
    const { AuditLog } = await import("@/models/AuditLog");
    expect(
      await AuditLog.countDocuments({
        entityId: registration.id,
        action: "registration:college-approve",
      }),
    ).toBe(1);
  });
  it("collects the union of missing profile fields once for selected events", async () => {
    const user = await User.create({
      email: "selection@example.test",
      name: "Player",
      collegeId: college,
      consent: { terms: true, privacy: true },
    });
    const events = await Event.insertMany([
      openEvent({ category: "men", requiredProfileFields: ["phone"] }),
      openEvent({ requiredProfileFields: ["rollNumber"] }),
    ]);
    vi.mocked(currentUser).mockResolvedValue(actor(user._id));
    const ids = events.map((event) => String(event._id));
    const preview = await previewSelection(ids);
    expect(new Set(preview.missing)).toEqual(new Set(["gender", "phone", "rollNumber"]));
    expect(
      await saveMissingDetails(ids, {
        fields: { gender: "male", phone: "9876543210", rollNumber: "A123" },
      }),
    ).toEqual({ ok: true });
    expect(await previewSelection(ids)).toMatchObject({ ok: true, missing: [] });
    await User.create({
      email: "same-phone@example.test",
      name: "Another Player",
      collegeId: college,
      phone: "+919876543210",
      gender: "male",
      rollNumber: "B456",
    });
    expect(await previewSelection(ids)).toMatchObject({
      warnings: ["This phone number is already used by another participant. Please verify it."],
    });
    const saved = await User.findById(user._id).lean();
    expect(saved).toMatchObject({ gender: "male", phone: "+919876543210", rollNumber: "A123" });
  });
});
