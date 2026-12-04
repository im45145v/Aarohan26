import Link from "next/link";
import { notFound } from "next/navigation";
import { can, getEventManagerEventIds } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { listStaffTeams } from "@/server/staff";

export default async function StaffTeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string; q?: string; page?: string }>;
}) {
  const user = await currentUser();
  if (!user) notFound();
  const query = await searchParams;
  const scoped = can(user, "registration:list") ||
    getEventManagerEventIds(user).some((eventId) => can(user, "registration:list", { eventId }));
  if (!scoped) notFound();
  const result = await listStaffTeams(user, query);
  const nextParams = new URLSearchParams(
    Object.fromEntries(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]))),
  );
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const pageHref = (page: number) => {
    const params = new URLSearchParams(nextParams);
    params.set("page", String(page));
    return `?${params}`;
  };
  return (
    <section>
      <h2 className="text-xl font-bold">Teams</h2>
      <p className="text-muted mt-1 text-sm">Rosters are visible only within your event or college grant.</p>
      <form method="get" className="mt-4 flex flex-col gap-2 sm:flex-row">
        {query.eventId && <input type="hidden" name="eventId" value={query.eventId} />}
        <label className="sr-only" htmlFor="team-search">Search teams</label>
        <input id="team-search" name="q" defaultValue={query.q ?? ""} placeholder="Search teams" className="border-input-border min-h-11 flex-1 rounded-xl border px-3 text-sm" />
        <button className="bg-court-blue text-on-accent min-h-11 rounded-full px-4 text-sm font-bold">Search</button>
      </form>
      <p className="text-muted mt-3 text-sm">{result.total} teams · page {result.page} of {pages}</p>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {result.rows.map((team) => (
          <li key={team.id} className="rounded-card bg-surface border-hairline border p-4">
            <Link href={`/staff/teams/${team.id}`} className="font-bold text-accent underline-offset-2 hover:underline">{team.name}</Link>
            <p className="text-muted mt-1 text-sm">{team.event} · {team.college}</p>
            <p className="mt-2 text-sm">{team.members.length} members · {team.status.replaceAll("_", " ")}</p>
          </li>
        ))}
      </ul>
      <nav aria-label="Team pages" className="mt-4 flex justify-between">
        {result.page > 1 ? <a className="text-accent min-h-11 inline-flex items-center font-semibold" href={pageHref(result.page - 1)}>Previous</a> : <span />}
        {result.page < pages ? <a className="text-accent min-h-11 inline-flex items-center font-semibold" href={pageHref(result.page + 1)}>Next</a> : <span />}
      </nav>
    </section>
  );
}
