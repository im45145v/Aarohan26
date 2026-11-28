import { notFound } from "next/navigation";
import { connectDb } from "@/lib/db";
import { Certificate } from "@/models/Certificate";
import { Event } from "@/models/Event";

export default async function VerifyCertificatePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  await connectDb();
  const certificate = await Certificate.findOne({ verifyCode: code }).lean();
  if (!certificate) notFound();
  const event = await Event.findById(certificate.eventId).select("title").lean();
  return (
    <main className="mx-auto max-w-lg p-6">
      <article className="rounded-xl border border-hairline bg-white p-6 text-center">
        <p className="text-accent text-xs font-bold uppercase">Verified certificate</p>
        <h1 className="mt-3 text-xl font-bold">{certificate.kind === "winner" ? `Winner - Rank ${certificate.rank}` : "Participation"}</h1>
        <p className="text-muted mt-2">{event?.title ?? "Aarohan26 event"}</p>
      </article>
    </main>
  );
}
