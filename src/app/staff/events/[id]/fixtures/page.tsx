import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { Fixture } from "@/models/Fixture";
import { currentUser } from "@/server/current-user";

export default async function FixturesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!user || (!can(user, "fixture:edit", { eventId: id }) && !can(user, "score:edit", { eventId: id }))) notFound();
  await connectDb();
  const fixtures = await Fixture.find({ eventId: id }).sort({ round: 1, matchNo: 1 }).lean();
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">Fixtures and live scores</h1>
      {fixtures.length === 0 ? (
        <p className="text-muted rounded-lg border border-hairline bg-white p-4 text-sm">No fixtures have been published.</p>
      ) : fixtures.map((fixture) => (
        <article key={String(fixture._id)} className="rounded-lg border border-hairline bg-white p-4">
          <p className="text-xs font-bold uppercase">{fixture.status}</p>
          <p className="mt-1 font-semibold">{fixture.sides?.map((side: { label: string }) => side.label).join(" vs ") || "TBD"}</p>
        </article>
      ))}
      <p className="text-muted text-xs">Use the fixtures API to publish or update scores; every change is audited.</p>
    </section>
  );
}
