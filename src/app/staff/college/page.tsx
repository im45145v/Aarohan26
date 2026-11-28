import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { getCollegeDashboard } from "@/server/staff";

const links = [
  ["Participants", "/staff/college/participants"],
  ["Teams", "/staff/college/teams"],
  ["Approval queue", "/staff/college/approvals"],
  ["Schedule", "/staff/college/schedule"],
];

export default async function CollegeDashboardPage() {
  const user = await currentUser();
  if (!user) notFound();
  let summary;
  try {
    summary = await getCollegeDashboard(user);
  } catch {
    notFound();
  }
  const stats = [
    ["Participants", summary.participantCount],
    ["Confirmed registrations", summary.confirmedCount],
    ["Teams", summary.teamCount],
    ["Pending payments", summary.pendingPayment],
    ["Waiting for approval", summary.pendingApproval],
    ["Checked in", "-"],
  ];
  return (
    <section>
      <h2 className="text-xl font-bold">College overview</h2>
      <p className="text-muted mt-1 text-sm">You can see your college only. Contact the organisers to change anything.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {summary.college.map((college) => <span key={college.id} className="bg-tint rounded-full px-3 py-1 text-sm font-semibold">{college.name}</span>)}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map(([label, value]) => (
          <article key={label} className="rounded-card bg-surface border-hairline border p-4">
            <p className="text-muted text-xs">{label}</p>
            <p className="mt-1 text-xl font-bold">{value}</p>
          </article>
        ))}
      </div>
      <nav className="mt-5 grid gap-3 sm:grid-cols-2">
        {links.map(([label, href]) => (
          <Link key={href} href={href} className="rounded-card bg-surface border-hairline hover:border-accent/40 border p-4 font-semibold">
            {label} <span aria-hidden="true">→</span>
          </Link>
        ))}
        <div className="rounded-card bg-panel border-hairline border p-4">
          <h3 className="font-semibold">Medal tally</h3>
          <p className="text-muted mt-1 text-sm">View your college results and the festival standings.</p>
          <Link className="text-accent mt-2 inline-flex min-h-11 items-center text-sm font-semibold" href="/scores">View medal tally</Link>
        </div>
      </nav>
    </section>
  );
}
