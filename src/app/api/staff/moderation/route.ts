import { NextResponse } from "next/server";
import { getEventManagerEventIds, isAdmin, can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { ChatChannel } from "@/models/ChatChannel";
import { ChatMessage } from "@/models/ChatMessage";
import { ChatReport } from "@/models/ChatReport";
import { User } from "@/models/User";
import { currentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await currentUser();
  if (!actor) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isAdmin(actor) && !getEventManagerEventIds(actor).length)
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  await connectDb();
  const reports = await ChatReport.find({ status: "open" }).sort({ createdAt: -1 }).limit(100).lean();
  const messages = await ChatMessage.find({ _id: { $in: reports.map((row) => row.messageId) } }).lean();
  const channelIds = [...new Set(messages.map((row) => String(row.channelId)))];
  const channels = await ChatChannel.find({ _id: { $in: channelIds } }).lean();
  const channelsById = new Map(channels.map((row) => [String(row._id), row]));
  const allowed = messages.filter((message) => {
    const channel = channelsById.get(String(message.channelId));
    if (!channel) return false;
    return can(actor, "chat:delete", {
      chat: {
        kind: channel.kind,
        eventId: channel.eventId ? String(channel.eventId) : undefined,
      },
    });
  });
  const authors = await User.find({ _id: { $in: allowed.map((row) => row.authorId) } }).select("name").lean();
  const authorNames = new Map(authors.map((row) => [String(row._id), row.name || "Attendee"]));
  return NextResponse.json({
    reports: reports.flatMap((report) => {
      const message = allowed.find((row) => String(row._id) === String(report.messageId));
      if (!message) return [];
      return [{
        id: String(report._id),
        messageId: String(message._id),
        channelId: String(message.channelId),
        channel: channelsById.get(String(message.channelId))?.name,
        author: authorNames.get(String(message.authorId)),
        body: message.body,
        reason: report.reason,
        createdAt: report.createdAt,
      }];
    }),
  }, { headers: { "Cache-Control": "no-store, private" } });
}
