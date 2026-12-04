import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { listStaffTeams } from "@/server/staff";
import { NudgeButton } from "@/components/staff/nudge-button";

export default async function CollegeTeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const user = await currentUser();
  if (!user) notFound();
  const query = await searchParams;
  const result = await listStaffTeams(user, query);
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const pageQuery = (page: number) => {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    params.set("page", String(page));
    return `?${params}`;
  };
  return (
    <section>
      <h2 className="text-xl font-bold">College teams</h2>
      <p className="text-muted mt-1 text-sm">Team data is filtered by your college grant; rosters are read-only.</p>
      <form method="get" className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="college-team-search">Search teams</label>
        <input id="college-team-search" name="q" defaultValue={query.q ?? ""} placeholder="Search teams" className="border-input-border min-h-11 flex-1 rounded-xl border px-3 text-sm" />
        <button className="bg-court-blue text-on-accent min-h-11 rounded-full px-4 text-sm font-bold">Search</button>
      </form>
      <p className="text-muted mt-3 text-sm">{result.total} teams · page {result.page} of {pages}</p>
      {result.rows.length === 0 && <p className="text-muted mt-4 text-sm">No teams have been created by participants from your college.</p>}
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {result.rows.map((team) => (
          <li key={team.id} className="rounded-card bg-surface border-hairline border p-4">
            <Link href={`/staff/teams/${team.id}`} className="font-bold text-accent underline-offset-2 hover:underline">{team.name}</Link>
            <p className="text-muted mt-1 text-sm">{team.event} · {team.members.length} members</p>
            <p className="mt-2 text-sm">Approval: {team.approval.status}</p>
            {team.approval.note && <p className="text-muted mt-1 text-sm">POC note: {team.approval.note}</p>}
            <p className="mt-1 text-xs">{(team.members as Array<{ name: string; paymentStatus?: string }>).map((member) => `${member.name}${member.paymentStatus ? ` (${member.paymentStatus})` : ""}`).join(" · ")}</p>
            {(team.members as Array<{ paymentStatus?: string }>).some((member) => member.paymentStatus === "pending") && (
              <div className="mt-2">
                <NudgeButton targetType="team" targetId={team.id} template="complete_payment" />
              </div>
            )}
          </li>
        ))}
      </ul>
      <nav aria-label="College team pages" className="mt-4 flex justify-between">
        {result.page > 1 ? <a className="text-accent min-h-11 inline-flex items-center font-semibold" href={pageQuery(result.page - 1)}>Previous</a> : <span />}
        {result.page < pages ? <a className="text-accent min-h-11 inline-flex items-center font-semibold" href={pageQuery(result.page + 1)}>Next</a> : <span />}
      </nav>
    </section>
  );
}
