import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { ChatMessage } from "@/models/ChatMessage";
import { User } from "@/models/User";
import { currentUser } from "@/server/current-user";
import { ChatRateLimitError, getReadableChannel, postChatMessage } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ channelId: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to read chat." }, { status: 401 });
  const { channelId } = await params;
  const access = await getReadableChannel(user, channelId);
  if (!access) return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  const query = new URL(request.url).searchParams;
  const parsed = z.object({ before: z.coerce.date().optional() }).safeParse({
    before: query.get("before") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid cursor." }, { status: 400 });
  await connectDb();
  const rows = await ChatMessage.find({
    channelId,
    ...(parsed.data.before ? { createdAt: { $lt: parsed.data.before } } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean<{ _id: { toString(): string }; authorId: { toString(): string }; body: string; createdAt: Date; deletedAt?: Date }[]>();
  const users = await User.find({ _id: { $in: rows.map((row) => row.authorId) } })
    .select("name")
    .lean<{ _id: { toString(): string }; name?: string }[]>();
  const names = new Map(users.map((row) => [row._id.toString(), row.name || "Attendee"]));
  const messages = rows.reverse().map((row) => ({
    id: row._id.toString(),
    authorId: row.authorId.toString(),
    author: names.get(row.authorId.toString()) || "Attendee",
    body: row.deletedAt && !isAdmin(user) ? "Message removed" : row.body,
    createdAt: row.createdAt.toISOString(),
    deleted: Boolean(row.deletedAt),
  }));
  return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ channelId: string }> },
) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to send a message." }, { status: 401 });
  const { channelId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid message." }, { status: 400 });
  }
  try {
    const message = await postChatMessage(user, channelId, body);
    return NextResponse.json(message, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send this message.";
    const limited = error instanceof ChatRateLimitError;
    return NextResponse.json({ error: message }, {
      status: limited ? 429 : 403,
      ...(limited ? { headers: { "Retry-After": "10" } } : {}),
    });
  }
}
