import Link from "next/link";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { can } from "@/lib/authz";
import { Certificate } from "@/models/Certificate";
import { Event } from "@/models/Event";
import { currentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

export default async function CertificatesPage() {
  const user = await currentUser();
  if (!user) {
    return (
      <article className="rounded-card border-hairline bg-surface p-5 text-center">
        <h2 className="font-bold">Sign in to view certificates</h2>
        <Link className="text-accent mt-3 inline-flex min-h-11 items-center font-bold" href="/sign-in">
          Sign in
        </Link>
      </article>
    );
  }
  await connectDb();
  const certificates = await Certificate.find({ userId: user.id })
    .populate({ path: "eventId", select: "title", model: Event })
    .sort({ issuedAt: -1 })
    .lean<{
      _id: unknown;
      eventId: { title: string };
      kind: "participation" | "winner";
      rank?: number;
      s3Key: string;
      issuedAt: Date;
    }[]>();
  const env = getServerEnv();
  const downloadable = [];
  if (env.APP_AWS_REGION && env.S3_BUCKET_CERTIFICATES) {
    const client = new S3Client({
      region: env.APP_AWS_REGION,
      ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
        ? { credentials: { accessKeyId: env.APP_AWS_ACCESS_KEY_ID, secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY } }
        : {}),
    });
    for (const certificate of certificates) {
      if (!can(user, "certificate:read", { userId: user.id })) continue;
      downloadable.push({
        id: String(certificate._id),
        title: certificate.eventId?.title || "Aarohan26",
        kind: certificate.kind,
        rank: certificate.rank,
        issuedAt: certificate.issuedAt,
        url: await getSignedUrl(client, new GetObjectCommand({
          Bucket: env.S3_BUCKET_CERTIFICATES,
          Key: certificate.s3Key,
        }), { expiresIn: 60 }),
      });
    }
  }
  return (
    <main className="mx-auto max-w-[720px]">
      <h2 className="text-xl font-bold">My certificates</h2>
      {downloadable.length === 0 ? (
        <p className="text-muted mt-3 text-sm">No certificates are ready yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {downloadable.map((certificate) => (
            <li key={certificate.id} className="rounded-card border-hairline bg-surface flex items-center justify-between gap-3 border p-4">
              <div>
                <p className="font-bold">{certificate.title}</p>
                <p className="text-muted mt-1 text-sm">
                  {certificate.kind === "winner" && certificate.rank
                    ? `Winner · Rank ${certificate.rank}`
                    : "Participation"}
                </p>
              </div>
              <a className="min-h-11 inline-flex items-center rounded-full bg-court-blue px-4 text-sm font-bold text-on-accent" href={certificate.url}>
                Download
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
