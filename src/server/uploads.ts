import { randomUUID } from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { can, type AuthzUser } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { User } from "@/models/User";

export const uploadSchema = z.object({
  type: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  size: z
    .number()
    .int()
    .positive()
    .max(5 * 1024 * 1024),
});
const uploadRequestSchema = uploadSchema.extend({
  checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
});

export function matchesFileSignature(type: string, bytes: Uint8Array): boolean {
  const startsWith = (signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  if (type === "image/png") return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === "image/jpeg") return startsWith([0xff, 0xd8, 0xff]);
  if (type === "application/pdf") return startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return false;
}
function storage() {
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.S3_BUCKET_UPLOADS)
    throw new Error("S3 uploads are not configured.");
  if (Boolean(env.APP_AWS_ACCESS_KEY_ID) !== Boolean(env.APP_AWS_SECRET_ACCESS_KEY))
    throw new Error("Both AWS credentials are required.");
  const client = new S3Client({
    region: env.APP_AWS_REGION,
    ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: env.APP_AWS_ACCESS_KEY_ID,
            secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });
  return { client, bucket: env.S3_BUCKET_UPLOADS };
}
export async function createUpload(user: AuthzUser, input: unknown) {
  const { type, size, checksum } = uploadRequestSchema.parse(input);
  const { client, bucket } = storage();
  const key = `uploads/${user.id}/${randomUUID()}`;
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: type,
    ContentLength: size,
    ChecksumSHA256: checksum,
  });
  const url = await getSignedUrl(client, command, {
    expiresIn: 300,
    signableHeaders: new Set(["content-type", "content-length", "host"]),
  });
  return { key, url };
}
export async function attachUpload(user: AuthzUser, input: unknown) {
  const key = z
    .string()
    .regex(new RegExp(`^uploads/${user.id}/[a-f0-9-]{36}$`))
    .parse(input);
  const { client, bucket } = storage();
  const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  const parsed = uploadSchema.safeParse({ type: head.ContentType, size: head.ContentLength });
  if (!parsed.success) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    throw new Error("Invalid file type or size.");
  }
  const object = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-7" }),
  );
  if (
    !object.Body ||
    !matchesFileSignature(parsed.data.type, await object.Body.transformToByteArray())
  ) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    throw new Error("The file contents do not match its type.");
  }
  const previous = await User.findOne({ _id: user.id, deletedAt: { $exists: false } })
    .select("+idDocKey")
    .lean();
  if (!previous) throw new Error("Account no longer exists.");
  if (previous.idDocKey && previous.idDocKey !== key) await deleteIdDocument(previous.idDocKey);
  const result = await User.updateOne(
    { _id: user.id, deletedAt: { $exists: false } },
    { $set: { idDocKey: key } },
  );
  if (!result.matchedCount) throw new Error("Account no longer exists.");
}
export async function getIdDocumentUrl(actor: AuthzUser, targetId: string): Promise<string | null> {
  const id = z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .parse(targetId);
  if (!can(actor, "user:read", { userId: id })) throw new Error("Not permitted.");
  await connectDb();
  const target = await User.findOne({ _id: id, deletedAt: { $exists: false } })
    .select("+idDocKey")
    .lean();
  if (!target?.idDocKey) return null;
  const { client, bucket } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: target.idDocKey }), {
    expiresIn: 60,
  });
}
export async function deleteIdDocument(key: string) {
  const { client, bucket } = storage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
