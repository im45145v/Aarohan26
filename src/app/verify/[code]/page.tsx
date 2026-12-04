import { connectDb } from "@/lib/db";
import { Certificate } from "@/models/Certificate";
import { Event } from "@/models/Event";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  let certificate: {
    kind: "participation" | "winner";
    rank?: number;
    issuedAt: Date;
    userId: { name?: string };
    eventId: { title: string };
  } | null = null;
  try {
    await connectDb();
    certificate = await Certificate.findOne({ verifyCode: code })
      .populate({ path: "userId", select: "name", model: User })
      .populate({ path: "eventId", select: "title", model: Event })
      .lean<{
        kind: "participation" | "winner";
        rank?: number;
        issuedAt: Date;
        userId: { name?: string };
        eventId: { title: string };
      }>();
  } catch {
    certificate = null;
  }
  if (!certificate) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <article className="rounded-xl border border-hairline bg-surface p-6 text-center">
          <h1 className="text-xl font-bold">Certificate not found</h1>
          <p className="text-muted mt-2">The verification code is invalid or has been revoked.</p>
        </article>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-lg p-6">
      <article className="rounded-xl border border-hairline bg-surface p-6 text-center">
        <h1 className="text-xl font-bold">Verified {certificate.kind} certificate</h1>
        <p className="mt-3 font-semibold">{certificate.userId?.name || "Aarohan26 Participant"}</p>
        <p className="text-muted mt-1">{certificate.eventId?.title}</p>
        {certificate.kind === "winner" && certificate.rank && (
          <p className="mt-2 text-sm">Rank {certificate.rank}</p>
        )}
        <p className="text-muted mt-3 text-xs">
          Issued {new Date(certificate.issuedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
        </p>
      </article>
    </main>
  );
}
