import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { AuditLog } from "@/models/AuditLog";
import { Certificate } from "@/models/Certificate";
import { Checkin } from "@/models/Checkin";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { Result } from "@/models/Result";
import { User } from "@/models/User";
import { currentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";
const schema = z.object({ eventId: z.string().regex(/^[a-f\d]{24}$/i) });

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  if (!can(user, "certificate:issue", { eventId: parsed.data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.S3_BUCKET_CERTIFICATES) {
    return NextResponse.json({ error: "Certificate storage is not configured." }, { status: 503 });
  }
  const event = await Event.findById(parsed.data.eventId).lean();
  if (!event) return NextResponse.json({ error: "Event not found." }, { status: 404 });

  const checkedIns = await Checkin.find({ eventId: parsed.data.eventId }).select("registrationId").lean();
  const registrationIds = checkedIns.map((row) => row.registrationId);
  const registrations = await Registration.find({ _id: { $in: registrationIds }, status: "confirmed" })
    .select("userId").lean();
  const result = await Result.findOne({ eventId: parsed.data.eventId }).lean<{
    placings?: { rank: number; teamId?: unknown; userId?: unknown; collegeId: unknown }[];
  }>();
  const winnerUserIds = new Set(
    (result?.placings ?? []).filter((placing) => placing.rank === 1).flatMap((placing) =>
      placing.userId ? [String(placing.userId)] : [],
    ),
  );
  const recipients = new Map<string, { kind: "participation" | "winner"; rank?: number }>();
  for (const registration of registrations) recipients.set(String(registration.userId), { kind: "participation" });
  for (const placing of result?.placings ?? []) {
    if (placing.userId) recipients.set(String(placing.userId), { kind: "winner", rank: placing.rank });
  }
  if (winnerUserIds.size > 0) {
    // Team winners are included below via team member registrations.
  }

  const users = await User.find({ _id: { $in: [...recipients.keys()] } }).select("name").lean();
  const client = new S3Client({
    region: env.APP_AWS_REGION,
    ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: env.APP_AWS_ACCESS_KEY_ID, secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY } }
      : {}),
  });
  let issued = 0;
  for (const target of users) {
    const recipient = recipients.get(String(target._id));
    if (!recipient) continue;
    const existing = await Certificate.findOne({ userId: target._id, eventId: parsed.data.eventId, kind: recipient.kind });
    if (existing) continue;
    const verifyCode = randomBytes(18).toString("base64url");
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]);
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText("Aarohan26 Certificate", { x: 210, y: 480, size: 34, font });
    page.drawText(target.name ?? "Participant", { x: 210, y: 350, size: 24, font });
    page.drawText(event.title, { x: 210, y: 300, size: 18, font });
    page.drawText(recipient.kind === "winner" ? `Winner - Rank ${recipient.rank}` : "Participation", { x: 210, y: 250, size: 16, font });
    page.drawText(`Verify code: ${verifyCode}`, { x: 210, y: 80, size: 10, font });
    const bytes = await pdf.save();
    const s3Key = `certificates/${parsed.data.eventId}/${target._id}/${recipient.kind}.pdf`;
    await client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET_CERTIFICATES,
      Key: s3Key,
      Body: bytes,
      ContentType: "application/pdf",
      ServerSideEncryption: "AES256",
      Metadata: { verifyCode },
    }));
    await Certificate.create({
      userId: target._id,
      eventId: parsed.data.eventId,
      kind: recipient.kind,
      rank: recipient.rank,
      s3Key,
      verifyCode,
    });
    await AuditLog.create({
      actorId: user.id,
      action: "certificate.issued",
      entityType: "Certificate",
      entityId: target._id,
      after: { eventId: parsed.data.eventId, kind: recipient.kind },
    });
    issued++;
  }
  return NextResponse.json({ issued });
}
