import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));

import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { Announcement } from "@/models/Announcement";
import { ChatChannel } from "@/models/ChatChannel";
import { ChatMessage } from "@/models/ChatMessage";
import { Notification } from "@/models/Notification";
import { Registration } from "@/models/Registration";
import { Star } from "@/models/Star";
import { Venue } from "@/models/Venue";
import { User } from "@/models/User";
import { Team } from "@/models/Team";
import { currentUser } from "@/server/current-user";
import { GET as getChatHistory } from "@/app/api/chat/[channelId]/messages/route";
import { getReadableChannel, publishDueAnnouncements, resolveAnnouncementAudience, sendDueReminders, sendPocNudge } from "./messaging";

const uri = process.env.MONGO_TEST_URI;

describe.runIf(Boolean(uri))("scheduled reminders", () => {
  const database = `aarohan_reminder_test_${randomUUID().replaceAll("-", "")}`;

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("FEST_START_DATE", "2026-12-01");
    vi.stubEnv("FEST_END_DATE", "2026-12-03");
    await connectDb();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  it("uses each due slot's venue and deduplicates overlapping job runs", async () => {
    const [oldVenue, firstVenue, secondVenue] = await Venue.create([
      { name: "Old venue", slug: "old", kind: "court" },
      { name: "First venue", slug: "first", kind: "court" },
      { name: "Second venue", slug: "second", kind: "court" },
    ]);
    const now = Date.now();
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Test event", slug: "reminder-test",
      category: "mixed", participation: "solo", feePaise: 0, feeUnit: "per_person",
      capacity: 10, regOpenAt: new Date(now - 60_000), regCloseAt: new Date(now + 60_000),
      rules: "Test rules", status: "open",
      slots: [
        { start: new Date(now - 60_000), end: new Date(now), venueId: oldVenue._id },
        { start: new Date(now + 9.5 * 60_000), end: new Date(now + 20 * 60_000), venueId: firstVenue._id },
        { start: new Date(now + 10.5 * 60_000), end: new Date(now + 21 * 60_000), venueId: secondVenue._id },
      ],
    });
    const userId = new mongoose.Types.ObjectId();
    await Registration.create({ userId, eventId: event._id, collegeId: new mongoose.Types.ObjectId(), status: "confirmed" });
    await Star.create({ userId, targetType: "event", targetId: String(event._id) });
    await mongoose.disconnect();

    await Promise.all([sendDueReminders(), sendDueReminders()]);
    const notifications = await Notification.find({ userId }).lean();
    expect(notifications).toHaveLength(2);
    expect(notifications.map((row) => row.link).sort()).toEqual(["/map?venue=first", "/map?venue=second"]);
    expect((await sendDueReminders()).notifications).toBe(0);
  });

  it("publishes one durable announcement and creates community channels once during overlap", async () => {
    const user = await User.create({ email: `user-${randomUUID()}@example.test`, name: "Test attendee" });
    const announcement = await Announcement.create({
      authorId: user._id, title: "Test announcement", body: "Test message",
      audience: { kind: "all" }, publishAt: new Date(Date.now() - 60_000),
      status: "scheduled", push: false,
    });
    await Promise.all(Array.from({ length: 4 }, () => publishDueAnnouncements()));
    expect(await ChatChannel.countDocuments({ kind: "announcements" })).toBe(1);
    expect(await ChatChannel.countDocuments({ kind: "poc" })).toBe(1);
    expect(await ChatMessage.countDocuments({ announcementId: announcement._id })).toBe(1);
    expect(await Notification.countDocuments({ announcementId: announcement._id, userId: user._id })).toBe(1);
    expect((await Announcement.findById(announcement._id).lean())?.status).toBe("published");
  });

  it("uses the same event-manager grant for event announcement delivery", async () => {
    const eventA = new mongoose.Types.ObjectId();
    const eventB = new mongoose.Types.ObjectId();
    const [managerA, managerB] = await User.create([
      { email: `${randomUUID()}@example.test`, roles: [
        { role: "event_manager", eventIds: [eventA] },
        { role: "volunteer", eventIds: [eventB] },
      ] },
      { email: `${randomUUID()}@example.test`, roles: [{ role: "event_manager", eventIds: [eventB] }] },
    ]);
    const audience = (await resolveAnnouncementAudience({ kind: "event", eventIds: [String(eventB)] })).map(String);
    expect(audience).toContain(String(managerB._id));
    expect(audience).not.toContain(String(managerA._id));
  });

  it("allows assigned managers and joined members, but not unrelated POCs, into event chat", async () => {
    const eventId = new mongoose.Types.ObjectId();
    const otherEvent = new mongoose.Types.ObjectId();
    const memberId = new mongoose.Types.ObjectId();
    const channel = await ChatChannel.create({
      kind: "event", eventId, name: "Event chat", ablyName: `chat:${randomUUID()}`,
    });

    await Registration.create({
      userId: memberId, eventId, collegeId: new mongoose.Types.ObjectId(), status: "confirmed",
    });
    const channelId = String(channel._id);
    const manager = { id: String(new mongoose.Types.ObjectId()), roles: [{ role: "event_manager" as const, eventIds: [eventId] }] };
    const otherManager = { id: String(new mongoose.Types.ObjectId()), roles: [{ role: "event_manager" as const, eventIds: [otherEvent] }] };
    const poc = { id: String(new mongoose.Types.ObjectId()), roles: [{ role: "college_poc" as const, collegeId: String(new mongoose.Types.ObjectId()) }] };
    const member = { id: String(memberId), roles: [{ role: "participant" as const }] };
    expect(await getReadableChannel(manager, channelId)).not.toBeNull();
    expect(await getReadableChannel(member, channelId)).not.toBeNull();
    expect(await getReadableChannel(otherManager, channelId)).toBeNull();
    expect(await getReadableChannel(poc, channelId)).toBeNull();
  });

  it("uses the POC grant rather than the profile college to authorize nudges", async () => {
    const ownCollege = new mongoose.Types.ObjectId();
    const otherCollege = new mongoose.Types.ObjectId();
    const eventId = new mongoose.Types.ObjectId();
    const poc = await User.create({
      email: `${randomUUID()}@example.test`, collegeId: otherCollege,
      roles: [{ role: "college_poc", collegeId: ownCollege }],
    });
    const [own, other] = await Registration.create([
      { userId: new mongoose.Types.ObjectId(), eventId, collegeId: ownCollege, status: "confirmed" },
      { userId: new mongoose.Types.ObjectId(), eventId, collegeId: otherCollege, status: "confirmed" },
    ]);
    const actor = { id: String(poc._id), roles: [{ role: "college_poc" as const, collegeId: ownCollege }] };
    const input = { targetType: "registration", template: "complete_profile" };
    await expect(sendPocNudge(actor, { ...input, targetId: String(other._id) }))
      .rejects.toMatchObject({ status: 403 });
    await sendPocNudge(actor, { ...input, targetId: String(own._id) });
    expect(await Notification.countDocuments({ userId: own.userId, kind: "nudge" })).toBe(1);
    expect(await Notification.countDocuments({ userId: other.userId, kind: "nudge" })).toBe(0);
  });

  it("isolates college-targeted announcements and team chat history", async () => {
    const ownCollege = new mongoose.Types.ObjectId();
    const otherCollege = new mongoose.Types.ObjectId();
    const eventId = new mongoose.Types.ObjectId();
    const [poc, other] = await User.create([
      { email: `${randomUUID()}@example.test`, name: "Own POC", collegeId: ownCollege,
        roles: [{ role: "college_poc", collegeId: ownCollege }] },
      { email: `${randomUUID()}@example.test`, name: "Other POC", collegeId: otherCollege,
        roles: [{ role: "college_poc", collegeId: otherCollege }] },
    ]);
    const audience = (await resolveAnnouncementAudience({
      kind: "college", collegeIds: [String(otherCollege)],
    })).map(String);
    expect(audience).toContain(String(other._id));
    expect(audience).not.toContain(String(poc._id));

    const [ownTeam, otherTeam] = await Team.create([
      { eventId, collegeId: ownCollege, name: "Own", captainId: poc._id,
        inviteCode: randomUUID(), members: [{ userId: poc._id, status: "joined" }] },
      { eventId, collegeId: otherCollege, name: "Other", captainId: other._id,
        inviteCode: randomUUID(), members: [{ userId: other._id, status: "joined" }] },
    ]);
    const [ownChannel, otherChannel] = await ChatChannel.create([
      { kind: "team", teamId: ownTeam._id, eventId, name: "Own", ablyName: `chat:${randomUUID()}` },
      { kind: "team", teamId: otherTeam._id, eventId, name: "Other", ablyName: `chat:${randomUUID()}` },
    ]);
    await ChatMessage.create([
      { channelId: ownChannel._id, authorId: poc._id, body: "Own message" },
      { channelId: otherChannel._id, authorId: other._id, body: "Other private message" },
    ]);
    vi.mocked(currentUser).mockResolvedValue({
      id: String(poc._id), roles: [{ role: "college_poc", collegeId: ownCollege }],
    });
    const request = new Request("https://app.example/api/chat/messages");
    const ownResponse = await getChatHistory(request, { params: Promise.resolve({ channelId: String(ownChannel._id) }) });
    const otherResponse = await getChatHistory(request, { params: Promise.resolve({ channelId: String(otherChannel._id) }) });
    expect(ownResponse.status).toBe(200);
    expect(await ownResponse.json()).toMatchObject({ messages: [{ body: "Own message" }] });
    expect(otherResponse.status).toBe(404);
    expect(await otherResponse.text()).not.toContain("Other private message");
  });
});
