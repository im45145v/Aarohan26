import { NextResponse } from "next/server";
import { z } from "zod";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { Certificate } from "@/models/Certificate";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { Result } from "@/models/Result";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { Notification } from "@/models/Notification";
import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/staff-route";
import { createCertificatePdf, createVerifyCode } from "@/server/certificates";

export const dynamic = "force-dynamic";
const schema = z.object({
  eventId: z.string().regex(/^[a-f\d]{24}$/i),
  limit: z.number().int().min(1).max(25).default(25),
}).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  if (!can(user, "certificate:issue", { eventId: parsed.data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (!process.env.APP_AWS_REGION || !process.env.S3_BUCKET_CERTIFICATES) {
    return NextResponse.json({ error: "Certificate storage is not configured." }, { status: 503 });
  }
  const env = getServerEnv();
  await connectDb();
  await Promise.all([Certificate.init(), Notification.init()]);
  const event = await Event.findById(parsed.data.eventId).lean<{ _id: unknown; title: string; status: string; participation: "solo" | "team" }>();
  if (!event) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  if (!["closed", "archived"].includes(event.status)) {
    return NextResponse.json({ error: "Close the event before issuing certificates." }, { status: 409 });
  }

  const candidates = new Map<string, { kind: "participation" | "winner"; rank?: number }>();
  const checkedIn = await Registration.find({
    eventId: event._id,
    status: "confirmed",
    checkedInAt: { $exists: true, $ne: null },
  }).select("userId").lean<{ userId: unknown }[]>();
  for (const registration of checkedIn) {
    candidates.set(`${String(registration.userId)}:participation`, { kind: "participation" });
  }

  const result = await Result.findOne({ eventId: event._id }).lean<{ placings: { rank: number; teamId?: unknown; userId?: unknown }[] }>();
  if (result) {
    for (const placing of result.placings) {
      let winnerIds: unknown[] = [];
      if (placing.teamId) {
        const team = await Team.findById(placing.teamId).select("captainId members").lean<{
          captainId: unknown;
          members: { userId?: unknown; status: string }[];
        }>();
        winnerIds = team ? [
          team.captainId,
          ...team.members.filter((member) => member.status === "joined").map((member) => member.userId),
        ].filter(Boolean) : [];
      } else if (placing.userId) {
        winnerIds = [placing.userId];
      }
      for (const userId of winnerIds) {
        const key = `${String(userId)}:winner`;
        candidates.set(key, { kind: "winner", rank: placing.rank });
      }
    }
  }

  const pending = [];
  for (const [key, candidate] of candidates) {
    const [userId] = key.split(":");
    const exists = await Certificate.exists({ userId, eventId: event._id, kind: candidate.kind });
    if (!exists) pending.push({ userId, ...candidate });
  }
  pending.sort((a, b) => a.userId.localeCompare(b.userId));
  const batch = pending.slice(0, parsed.data.limit);

  const client = new S3Client({
    region: env.APP_AWS_REGION,
    ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: env.APP_AWS_ACCESS_KEY_ID, secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY } }
      : {}),
  });
  let issued = 0;
  for (const item of batch) {
    const user = await User.findById(item.userId).select("name").lean<{ name?: string }>();
    if (!user) continue;
    const key = `certificates/${parsed.data.eventId}/${item.userId}/${item.kind}.pdf`;
    const existing = await Certificate.findOne({ userId: item.userId, eventId: event._id, kind: item.kind }).lean();
    let verifyCode = existing?.verifyCode;
    if (!verifyCode) verifyCode = createVerifyCode();
    const pdf = await createCertificatePdf({
      name: user.name?.trim() || "Aarohan26 Participant",
      eventTitle: event.title,
      kind: item.kind,
      rank: item.rank,
      verifyCode,
    });
    await client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET_CERTIFICATES,
      Key: key,
      Body: pdf,
      ContentType: "application/pdf",
      ServerSideEncryption: "AES256",
      CacheControl: "private, max-age=60",
    }));
    try {
      const certificate = await Certificate.findOneAndUpdate(
        { userId: item.userId, eventId: event._id, kind: item.kind },
        { $setOnInsert: { s3Key: key, verifyCode, rank: item.rank } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      if (certificate) {
        await Notification.updateOne(
          { dedupeKey: `certificate:${certificate._id}:${item.userId}` },
          { $setOnInsert: {
            userId: item.userId,
            kind: "certificate",
            title: "Certificate ready",
            body: `${event.title} certificate is ready to download.`,
            link: "/me/certificates",
            dedupeKey: `certificate:${certificate._id}:${item.userId}`,
          } },
          { upsert: true },
        ).catch(() => undefined);
        issued++;
      }
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  return NextResponse.json({
    issued,
    remaining: Math.max(pending.length - batch.length, 0),
  });
}
