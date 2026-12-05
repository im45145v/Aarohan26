import "server-only";

import Ably from "ably";
import * as webpush from "web-push";
import mongoose from "mongoose";
import { z } from "zod";
import { can, getEventManagerEventIds, isAdmin, type AuthzUser, type Grant } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { getPublicEnv, getServerEnv } from "@/lib/env";
import { isPublicEvent } from "@/lib/demo-data";
import { consumeRateLimit } from "@/lib/rate-limit";
import { AuditLog } from "@/models/AuditLog";
import { Announcement } from "@/models/Announcement";
import { ChatChannel } from "@/models/ChatChannel";
import { ChatMessage } from "@/models/ChatMessage";
import { ChatMute } from "@/models/ChatMute";
import { ChatRead } from "@/models/ChatRead";
import { ChatReport } from "@/models/ChatReport";
import { Event } from "@/models/Event";
import { Notification } from "@/models/Notification";
import { resolveCollegeAudience } from "@/lib/messaging-policy";
import { NudgeRecord } from "@/models/NudgeRecord";
import { PushSubscription } from "@/models/PushSubscription";
import { Registration } from "@/models/Registration";
import { Star } from "@/models/Star";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { Venue } from "@/models/Venue";

const objectId = (value: string) => mongoose.Types.ObjectId.isValid(value);
const announcementInput = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
  link: z.string().trim().max(300).optional().default(""),
  audience: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("all") }),
    z.object({ kind: z.literal("poc") }),
    z.object({ kind: z.literal("event"), eventIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(50) }),
    z.object({ kind: z.literal("college"), collegeIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(50) }),
    z.object({ kind: z.literal("role"), roles: z.array(z.enum(["participant", "volunteer", "event_manager", "college_poc"])).min(1).max(4) }),
  ]),
  publishAt: z.coerce.date().optional(),
  push: z.boolean().default(false),
  pinned: z.boolean().default(false),
});

type ChannelDoc = {
  _id: mongoose.Types.ObjectId;
  kind: "event" | "team" | "announcements" | "poc" | "dm";
  name: string;
  eventId?: mongoose.Types.ObjectId;
  teamId?: mongoose.Types.ObjectId;
  memberIds?: mongoose.Types.ObjectId[];
  readOnlyForParticipants?: boolean;
  ablyName: string;
};

export class NudgeError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export class ChatRateLimitError extends Error {
  constructor() {
    super("You're sending messages too quickly. Try again shortly.");
  }
}

function ablyRest() {
  const key = getServerEnv().ABLY_API_KEY;
  if (!key) throw new Error("Realtime is not configured.");
  return new Ably.Rest({ key });
}

export async function publishRealtime(channel: string, name: string, data: unknown) {
  await ablyRest().channels.get(channel).publish(name, data);
}

export async function publishScoreUpdate(eventId: string) {
  const event = await Event.findById(eventId).select("status isDemo").lean<{
    status: string;
    isDemo?: boolean;
  }>();
  if (!event || !isPublicEvent(event.status, event.isDemo, getServerEnv().NEXT_PUBLIC_DEMO)) return;
  const update = { eventId };
  await Promise.all([
    publishRealtime("scores:live", "score.update", update),
    publishRealtime(`scores:event:${eventId}`, "score.update", update),
  ]);
}

async function ensureChannel(
  kind: ChannelDoc["kind"],
  key: { eventId?: string; teamId?: string },
  name: string,
) {
  const query = kind === "event" ? { kind, eventId: key.eventId } : kind === "team" ? { kind, teamId: key.teamId } : { kind };
  const id = new mongoose.Types.ObjectId();
  await ChatChannel.init();
  try {
    return (await ChatChannel.findOneAndUpdate(
      query,
      {
        $setOnInsert: {
          _id: id,
          kind,
          name,
          ...(key.eventId ? { eventId: key.eventId } : {}),
          ...(key.teamId ? { teamId: key.teamId } : {}),
          readOnlyForParticipants: kind === "announcements",
          ablyName: `chat:${id.toString()}`,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean()) as ChannelDoc;
  } catch (error) {
    if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 11000) throw error;
    const existing = await ChatChannel.findOne(query).lean<ChannelDoc>();
    if (!existing) throw error;
    return existing;
  }
}

async function ensureCommunityChannels() {
  await Promise.all([
    ensureChannel("announcements", {}, "Announcements"),
    ensureChannel("poc", {}, "POCs and organisers"),
  ]);
}

function channelResource(channel: ChannelDoc, member: boolean) {
  return {
    kind: channel.kind,
    eventId: channel.eventId ? String(channel.eventId) : undefined,
    isMember: member,
    readOnlyForParticipants: channel.readOnlyForParticipants,
  } as const;
}

export async function isChannelMember(channel: ChannelDoc, userId: string): Promise<boolean> {
  if (channel.kind === "announcements") return true;
  if (channel.kind === "poc") return false;
  if (channel.kind === "dm") return Boolean(channel.memberIds?.some((id) => String(id) === userId));
  if (channel.kind === "event" && channel.eventId) {
    return Boolean(await Registration.exists({
      userId, eventId: channel.eventId, status: { $in: ["confirmed", "pending_payment"] },
    }));
  }
  if (channel.kind === "team" && channel.teamId) {
    return Boolean(await Team.exists({
      _id: channel.teamId, members: { $elemMatch: { userId, status: "joined" } },
    }));
  }
  return false;
}

export async function getChannelsForUser(actor: AuthzUser) {
  await ensureCommunityChannels();
  const managerEventIds = getEventManagerEventIds(actor);
  const [registrations, teams, allChannels] = await Promise.all([
    Registration.find({ userId: actor.id, status: { $in: ["confirmed", "pending_payment"] } }).select("eventId").lean<{ eventId: mongoose.Types.ObjectId }[]>(),
    Team.find({ $or: [
      { "members.userId": actor.id, "members.status": "joined" },
      ...(managerEventIds.length ? [{ eventId: { $in: managerEventIds } }] : []),
    ] }).select("_id eventId name").lean<{ _id: mongoose.Types.ObjectId; eventId: mongoose.Types.ObjectId; name: string }[]>(),
    isAdmin(actor) ? ChatChannel.find({ kind: { $in: ["event", "team"] } }).lean<ChannelDoc[]>() : Promise.resolve([] as ChannelDoc[]),
  ]);
  const eventIds = [...new Set([...registrations.map((row) => String(row.eventId)), ...managerEventIds])];
  const eventRows = await Event.find({ _id: { $in: eventIds } }).select("_id title").lean<{ _id: mongoose.Types.ObjectId; title: string }[]>();
  const eventChannels = await Promise.all(eventRows.map((row) => ensureChannel("event", { eventId: String(row._id) }, row.title)));
  const teamChannels = await Promise.all(teams.map((team) => ensureChannel("team", { teamId: String(team._id) }, team.name)));
  const community = await ChatChannel.find({ kind: { $in: ["announcements", "poc"] } }).lean<ChannelDoc[]>();
  const candidates = [...eventChannels, ...teamChannels, ...community, ...allChannels];
  const seen = new Set<string>();
  const available: {
    id: string;
    kind: ChannelDoc["kind"];
    name: string;
    ablyName: string;
    readOnly: boolean;
    canModerate: boolean;
    unread: number;
  }[] = [];
  for (const channel of candidates) {
    const id = String(channel._id);
    if (seen.has(id)) continue;
    seen.add(id);
    const member = await isChannelMember(channel, actor.id);
    if (can(actor, "chat:read", { chat: channelResource(channel, member) })) {
      const read = await ChatRead.findOne({ userId: actor.id, channelId: id }).select("lastReadAt").lean<{ lastReadAt?: Date }>();
      const unread = await ChatMessage.countDocuments({
        channelId: id,
        authorId: { $ne: actor.id },
        createdAt: { $gt: read?.lastReadAt ?? new Date(0) },
      });
      available.push({
        id,
        kind: channel.kind,
        name: channel.name,
        ablyName: channel.ablyName,
        readOnly: channel.readOnlyForParticipants === true && !can(actor, "chat:post", { chat: channelResource(channel, member) }),
        canModerate: can(actor, "chat:delete", { chat: channelResource(channel, member) }),
        unread,
      });
    }
  }
  return available;
}

export async function getReadableChannel(actor: AuthzUser, channelId: string) {
  if (!objectId(channelId)) return null;
  const channel = await ChatChannel.findById(channelId).lean<ChannelDoc>();
  if (!channel) return null;
  const member = await isChannelMember(channel, actor.id);
  const resource = channelResource(channel, member);
  if (!can(actor, "chat:read", { chat: resource })) return null;
  return { channel, resource };
}

export async function issueAblyToken(actor: AuthzUser) {
  const channels = await getChannelsForUser(actor);
  const capabilities = Object.fromEntries([
    [`user:${actor.id}`, ["subscribe"]],
    ["scores:live", ["subscribe"]],
    ["scores:event:*", ["subscribe"]],
    ...channels.map((channel) => [channel.ablyName, ["subscribe"]]),
  ]);
  return ablyRest().auth.createTokenRequest({
    clientId: actor.id,
    capability: JSON.stringify(capabilities),
    ttl: 30 * 60 * 1000,
  });
}

export async function postChatMessage(actor: AuthzUser, channelId: string, input: unknown) {
  const parsed = z.object({ body: z.string().trim().min(1).max(1000) }).safeParse(input);
  if (!parsed.success) throw new Error("Write a message up to 1000 characters.");
  const access = await getReadableChannel(actor, channelId);
  if (!access || !can(actor, "chat:post", { chat: access.resource })) throw new Error("You cannot post in this channel.");
  const allowed = await consumeRateLimit(`chat:${actor.id}`, 5, 10_000);
  if (!allowed) throw new ChatRateLimitError();
  const mute = await ChatMute.findOne({
    userId: actor.id,
    until: { $gt: new Date() },
    $or: [{ channelId: access.channel._id }, { channelId: null }],
  }).lean();
  if (mute) throw new Error("You are muted in this channel for now.");
  const message = await ChatMessage.create({
    channelId: access.channel._id,
    authorId: actor.id,
    body: parsed.data.body,
  });
  const author = await User.findById(actor.id).select("name").lean<{ name?: string }>();
  const payload = {
    id: String(message._id),
    authorId: actor.id,
    author: author?.name || "Attendee",
    body: message.body,
    createdAt: message.createdAt.toISOString(),
  };
  await publishRealtime(access.channel.ablyName, "message", payload);
  return payload;
}

export async function resolveAnnouncementAudience(audience: z.infer<typeof announcementInput>["audience"]) {
  let ids: mongoose.Types.ObjectId[] = [];
  if (audience.kind === "all") {
    ids = await User.find({ deletedAt: { $exists: false } }).distinct("_id");
  } else if (audience.kind === "event") {
    ids = await Registration.find({
      eventId: { $in: audience.eventIds },
      status: { $in: ["confirmed", "pending_payment"] },
    }).distinct("userId");
    const managers = await User.find({
      roles: { $elemMatch: { role: "event_manager", eventIds: { $in: audience.eventIds } } },
      deletedAt: { $exists: false },
    }).distinct("_id");
    ids.push(...managers);
  } else if (audience.kind === "college") {
    const users = await User.find({ deletedAt: { $exists: false } })
      .select("collegeId roles")
      .lean<{ _id: mongoose.Types.ObjectId; collegeId?: mongoose.Types.ObjectId; roles?: Grant[] }[]>();
    const resolved = resolveCollegeAudience(
      users.map((user) => ({
        id: String(user._id),
        collegeId: user.collegeId ? String(user.collegeId) : undefined,
        roles: user.roles ?? [],
      })),
      audience.collegeIds,
    );
    ids = resolved.map((id) => new mongoose.Types.ObjectId(id));
  } else if (audience.kind === "role") {
    ids = await User.find({ "roles.role": { $in: audience.roles }, deletedAt: { $exists: false } }).distinct("_id");
    if (audience.roles.includes("participant")) {
      ids.push(...await User.find({ roles: { $size: 0 }, deletedAt: { $exists: false } }).distinct("_id"));
    }
  } else {
    ids = await User.find({ "roles.role": { $in: ["college_poc", "event_manager", "admin"] }, deletedAt: { $exists: false } }).distinct("_id");
  }
  return [...new Map(ids.map((id) => [String(id), id])).values()];
}

export async function createAnnouncement(actor: AuthzUser, input: unknown, testSend = false) {
  const parsed = announcementInput.safeParse(input);
  if (!parsed.success) throw new Error("Check the announcement details.");
  if (!can(actor, "announcement:create", { audience: parsed.data.audience })) throw new Error("You cannot send to that audience.");
  if (parsed.data.audience.kind === "event" && !isAdmin(actor) &&
      !parsed.data.audience.eventIds.every((eventId) => getEventManagerEventIds(actor).includes(eventId))) {
    throw new Error("You can only announce to your assigned events.");
  }
  const at = testSend ? new Date() : parsed.data.publishAt ?? new Date();
  const publishNow = !testSend && at <= new Date();
  const row = await Announcement.create({
    ...parsed.data,
    audience: parsed.data.audience,
    authorId: actor.id,
    publishAt: at,
    status: testSend || publishNow ? "published" : "scheduled",
    publishedAt: testSend || publishNow ? at : undefined,
  });
  if (testSend) {
    const notification = await createInboxNotification({
      userId: actor.id,
      kind: "announcement",
      title: `Test: ${row.title}`,
      body: row.body,
      link: row.link,
      dedupeKey: `announcement-test:${row._id}:${actor.id}`,
    });
    if (notification && row.push) await sendPushToUser(actor.id, notification);
  } else if (publishNow) {
    await deliverAnnouncement(row);
  }
  return { id: String(row._id), status: row.status };
}

export async function deliverAnnouncement(announcement: {
  _id: mongoose.Types.ObjectId;
  authorId?: mongoose.Types.ObjectId;
  title: string;
  body: string;
  link?: string;
  push: boolean;
  pinned?: boolean;
  audience: z.infer<typeof announcementInput>["audience"];
}) {
  await Promise.all([ChatMessage.init(), Notification.init()]);
  await ensureCommunityChannels();
  const ids = await resolveAnnouncementAudience(announcement.audience);
  if (announcement.audience.kind === "all" && announcement.authorId) {
    const channel = await ChatChannel.findOne({ kind: "announcements" }).lean<ChannelDoc>();
    if (channel) {
      const message = await ChatMessage.findOneAndUpdate(
        { announcementId: announcement._id },
        { $setOnInsert: { channelId: channel._id, authorId: announcement.authorId, announcementId: announcement._id, body: `${announcement.title}\n${announcement.body}`.slice(0, 1000) } },
        { upsert: true, new: true },
      ).lean<{ _id: mongoose.Types.ObjectId; channelId: mongoose.Types.ObjectId; authorId: mongoose.Types.ObjectId; body: string; createdAt: Date }>();
      if (!message) throw new Error("Announcement channel post failed.");
      await publishRealtime(channel.ablyName, "message", {
        id: String(message._id), authorId: String(message.authorId), author: "Organisers",
        body: message.body.slice(0, 1000), createdAt: message.createdAt.toISOString(),
      }).catch(() => undefined);
    }
  }
  for (const userId of ids) {
    const dedupeKey = `announcement:${announcement._id}:${userId}`;
    let created;
    try {
      created = await Notification.create({
        userId, kind: "announcement", title: announcement.title, body: announcement.body,
        link: announcement.link, announcementId: announcement._id, pinned: announcement.pinned,
        dedupeKey,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) continue;
      throw error;
    }
    try {
      await publishRealtime(`user:${userId}`, "notification", {
        id: String(created._id), title: created.title, body: created.body, link: created.link,
      });
    } catch {
      // The durable inbox row remains authoritative if realtime is unavailable.
    }
    if (announcement.push) await sendPushToUser(String(userId), created, "announcementsEnabled");
  }
  return ids.length;
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; link?: string },
  preference: "announcementsEnabled" | "remindersEnabled" = "announcementsEnabled",
) {
  const env = getServerEnv();
  const publicKey = getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT || !publicKey) return 0;
  webpush.setVapidDetails(env.VAPID_SUBJECT, publicKey, env.VAPID_PRIVATE_KEY);
  const subscriptions = await PushSubscription.find({ userId, [preference]: true })
    .select("+endpoint +keys.p256dh +keys.auth")
    .lean<{ _id: mongoose.Types.ObjectId; endpoint: string; keys: { p256dh: string; auth: string } }[]>();
  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        JSON.stringify({ title: payload.title, body: payload.body, link: payload.link || "/inbox" }),
        { TTL: 60 },
      );
      sent++;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await PushSubscription.deleteOne({ _id: subscription._id });
    }
  }
  return sent;
}

export async function publishDueAnnouncements() {
  await connectDb();
  await Notification.init();
  const due = await Announcement.find({ status: "scheduled", publishAt: { $lte: new Date() } }).limit(50);
  let count = 0;
  for (const announcement of due) {
    count += await deliverAnnouncement(announcement);
    await Announcement.updateOne(
      { _id: announcement._id, status: "scheduled" },
      { $set: { status: "published", publishedAt: new Date() } },
    );
  }
  return { announcements: due.length, notifications: count };
}

export async function createInboxNotification(input: {
  userId: string; kind: "announcement" | "reminder" | "nudge"; title: string; body: string; link?: string; dedupeKey: string;
}) {
  await Notification.init();
  try {
    const notification = await Notification.create(input);
    await publishRealtime(`user:${input.userId}`, "notification", {
      id: String(notification._id), title: notification.title, body: notification.body, link: notification.link,
    }).catch(() => undefined);
    return notification;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}

export async function listNotifications(userId: string) {
  const rows = await Notification.find({ userId })
    .select("kind title body link readAt createdAt pinned")
    .sort({ pinned: -1, createdAt: -1 })
    .limit(100)
    .lean();
  return rows.map((row) => ({
    _id: String(row._id),
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt,
    createdAt: row.createdAt,
    pinned: row.pinned,
  }));
}

export async function markNotificationRead(userId: string, id: string) {
  if (!objectId(id)) return false;
  return Boolean((await Notification.updateOne({ _id: id, userId, readAt: { $exists: false } }, { $set: { readAt: new Date() } })).modifiedCount);
}

export async function markChatRead(actor: AuthzUser, channelId: string) {
  const access = await getReadableChannel(actor, channelId);
  if (!access) return false;
  await ChatRead.updateOne(
    { userId: actor.id, channelId },
    { $set: { lastReadAt: new Date() } },
    { upsert: true },
  );
  return true;
}

export async function reportChatMessage(actor: AuthzUser, messageId: string, reason: string) {
  const parsed = z.object({ messageId: z.string().regex(/^[a-f\d]{24}$/i), reason: z.string().trim().min(1).max(300) }).safeParse({ messageId, reason });
  if (!parsed.success) throw new Error("Provide a short reason.");
  const message = await ChatMessage.findById(parsed.data.messageId).lean<{ _id: mongoose.Types.ObjectId; channelId: mongoose.Types.ObjectId }>();
  if (!message) throw new Error("Message not found.");
  const access = await getReadableChannel(actor, String(message.channelId));
  if (!access || !can(actor, "chat:report", { chat: access.resource })) throw new Error("You cannot report this message.");
  await ChatReport.updateOne(
    { messageId: message._id, reporterId: actor.id },
    { $setOnInsert: { reason: parsed.data.reason } },
    { upsert: true },
  );
}

export async function moderateChat(
  actor: AuthzUser,
  input: unknown,
) {
  const parsed = z.discriminatedUnion("action", [
    z.object({ action: z.literal("delete"), messageId: z.string().regex(/^[a-f\d]{24}$/i) }),
    z.object({ action: z.literal("mute"), userId: z.string().regex(/^[a-f\d]{24}$/i), channelId: z.string().regex(/^[a-f\d]{24}$/i).optional(), minutes: z.number().int().min(1).max(10080) }),
  ]).safeParse(input);
  if (!parsed.success) throw new Error("Invalid moderation request.");
  if (parsed.data.action === "delete") {
    const message = await ChatMessage.findById(parsed.data.messageId).lean<{ _id: mongoose.Types.ObjectId; channelId: mongoose.Types.ObjectId; body: string }>();
    if (!message) throw new Error("Message not found.");
    const access = await getReadableChannel(actor, String(message.channelId));
    if (!access || !can(actor, "chat:delete", { chat: access.resource })) throw new Error("You cannot moderate this channel.");
    await ChatMessage.updateOne({ _id: message._id }, { $set: { deletedAt: new Date(), deletedBy: actor.id } });
    await AuditLog.create({ actorId: actor.id, action: "chat.message.delete", entityType: "ChatMessage", entityId: message._id, before: { body: message.body }, after: { deleted: true } });
    await publishRealtime(access.channel.ablyName, "deleted", { id: String(message._id) }).catch(() => undefined);
    return;
  }
  const target = await User.findById(parsed.data.userId).select("collegeId").lean<{ collegeId?: mongoose.Types.ObjectId }>();
  if (!target) throw new Error("User not found.");
  const channel = parsed.data.channelId ? await ChatChannel.findById(parsed.data.channelId).lean<ChannelDoc>() : null;
  const resource = channel ? channelResource(channel, false) : undefined;
  if (!can(actor, "chat:mute", resource ? { chat: resource } : {})) throw new Error("You cannot mute users here.");
  const until = new Date(Date.now() + parsed.data.minutes * 60_000);
  await ChatMute.create({ channelId: channel?._id ?? null, userId: parsed.data.userId, until, byUserId: actor.id });
  await AuditLog.create({ actorId: actor.id, action: "chat.user.mute", entityType: "User", entityId: new mongoose.Types.ObjectId(parsed.data.userId), after: { until, channelId: channel?._id ?? null } });
}

export async function sendPocNudge(actor: AuthzUser, input: unknown) {
  const parsed = z.object({
    targetType: z.enum(["team", "registration"]),
    targetId: z.string().regex(/^[a-f\d]{24}$/i),
    template: z.enum(["complete_payment", "complete_profile", "confirm_roster"]),
    note: z.string().trim().max(140).optional(),
  }).safeParse(input);
  if (!parsed.success) throw new NudgeError("Invalid nudge.", 400);
  const target = parsed.data.targetType === "team"
    ? await Team.findById(parsed.data.targetId).select("collegeId captainId eventId members").lean<{ collegeId: mongoose.Types.ObjectId; captainId: mongoose.Types.ObjectId; eventId: mongoose.Types.ObjectId; members: { userId?: mongoose.Types.ObjectId }[] }>()
    : await Registration.findById(parsed.data.targetId).select("collegeId userId eventId teamId").lean<{ collegeId: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId; eventId: mongoose.Types.ObjectId; teamId?: mongoose.Types.ObjectId }>();
  if (!target) throw new NudgeError("Nudge target not found.", 404);
  if (!can(actor, "nudge:send", { collegeId: String(target.collegeId) }))
    throw new NudgeError("You cannot nudge this college.", 403);
  const since = new Date(Date.now() - 6 * 60 * 60_000);
  const already = await NudgeRecord.exists({ targetType: parsed.data.targetType, targetId: parsed.data.targetId, sentAt: { $gte: since } });
  if (already) throw new NudgeError("A nudge was sent recently. Try again later.", 429);
  const bucket = Math.floor(Date.now() / (6 * 60 * 60_000));
  try {
    await NudgeRecord.create({
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      actorId: actor.id,
      cooldownBucket: bucket,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw new NudgeError("A nudge was sent recently. Try again later.", 429);
    throw error;
  }
  const messages = {
    complete_payment: "Please complete payment for your registration.",
    complete_profile: "Please complete the profile details needed for this event.",
    confirm_roster: "Please confirm your event roster.",
  } as const;
  const recipients = parsed.data.targetType === "team"
    ? [String((target as { captainId: mongoose.Types.ObjectId }).captainId)]
    : [String((target as { userId: mongoose.Types.ObjectId }).userId)];
  for (const userId of recipients) {
    const notification = await createInboxNotification({
      userId, kind: "nudge", title: "A note from your college POC",
      body: [messages[parsed.data.template], parsed.data.note].filter(Boolean).join(" "),
      link: "/me", dedupeKey: `nudge:${parsed.data.targetType}:${parsed.data.targetId}:${Date.now()}`,
    });
    if (notification) await sendPushToUser(userId, notification, "announcementsEnabled");
  }
  await AuditLog.create({ actorId: actor.id, action: "college.nudge", entityType: parsed.data.targetType, entityId: new mongoose.Types.ObjectId(parsed.data.targetId), after: { template: parsed.data.template } });
}

export async function sendDueReminders() {
  await connectDb();
  await Notification.init();
  const now = new Date();
  const from = new Date(now.getTime() + 9 * 60_000);
  const to = new Date(now.getTime() + 11 * 60_000);
  const events = await Event.find({ slots: { $elemMatch: { start: { $gte: from, $lte: to } } } }).select("_id title slug slots").lean<{ _id: mongoose.Types.ObjectId; title: string; slug: string; slots: { start: Date; venueId: mongoose.Types.ObjectId }[] }[]>();
  const venueIds = [...new Set(events.flatMap((event) => event.slots.map((slot) => String(slot.venueId))))];
  const venues = await Venue.find({ _id: { $in: venueIds } }).select("_id slug").lean<{ _id: mongoose.Types.ObjectId; slug: string }[]>();
  const venueSlug = new Map(venues.map((venue) => [String(venue._id), venue.slug]));
  let created = 0;
  for (const event of events) {
    const users = await Registration.find({ eventId: event._id, status: "confirmed" }).select("userId").lean<{ userId: mongoose.Types.ObjectId }[]>();
    const followers = await Star.find({ targetType: "event", targetId: event._id }).select("userId").lean<{ userId: mongoose.Types.ObjectId }[]>();
    const userIds = [...new Set([...users, ...followers].map((row) => String(row.userId)))];
    for (const slot of event.slots.filter((item) => item.start >= from && item.start <= to)) {
      for (const userId of userIds) {
        const slug = venueSlug.get(String(slot.venueId));
        const notification = await createInboxNotification({
          userId, kind: "reminder", title: `Coming up: ${event.title}`,
          body: "Your event starts in about 10 minutes.",
          link: slug ? `/map?venue=${encodeURIComponent(slug)}` : `/events/${event.slug}`,
          dedupeKey: `reminder:${event._id}:${userId}:${slot.start.toISOString()}`,
        });
        if (notification) {
          created++;
          await sendPushToUser(userId, notification, "remindersEnabled");
        }
      }
    }
  }
  return { notifications: created };
}

export async function getNotificationUnreadCount(userId: string) {
  return Notification.countDocuments({ userId, readAt: { $exists: false } });
}
