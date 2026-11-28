import { NextResponse } from "next/server";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { Certificate } from "@/models/Certificate";
import { Event } from "@/models/Event";
import { currentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  await connectDb();
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (id && !z.string().regex(/^[a-f\d]{24}$/i).safeParse(id).success) {
    return NextResponse.json({ error: "Invalid certificate." }, { status: 400 });
  }
  const query = id ? { _id: id, userId: user.id } : { userId: user.id };
  const certificates = await Certificate.find(query).populate({ path: "eventId", select: "title", model: Event }).lean();
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.S3_BUCKET_CERTIFICATES) {
    return NextResponse.json({ error: "Certificate storage is not configured." }, { status: 503 });
  }
  const client = new S3Client({
    region: env.APP_AWS_REGION,
    ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: env.APP_AWS_ACCESS_KEY_ID, secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY } }
      : {}),
  });
  const result = [];
  for (const certificate of certificates) {
    if (!can(user, "certificate:read", { userId: String(certificate.userId) })) continue;
    const url = await getSignedUrl(client, new GetObjectCommand({
      Bucket: env.S3_BUCKET_CERTIFICATES,
      Key: certificate.s3Key,
    }), { expiresIn: 60 });
    result.push({ id: String(certificate._id), event: certificate.eventId, kind: certificate.kind, rank: certificate.rank, verifyCode: certificate.verifyCode, url });
  }
  return NextResponse.json({ certificates: result }, { headers: { "Cache-Control": "private, no-store" } });
}
