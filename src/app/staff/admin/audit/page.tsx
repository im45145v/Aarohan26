import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { listAdminAudit } from "@/server/staff";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; entityType?: string; page?: string }>;
}) {
  const user = await currentUser();
  if (!user || !can(user, "audit:read")) notFound();
  const params = await searchParams;
  const data = await listAdminAudit(user, params);
  return (
    <section>
      <h2 className="text-xl font-bold">Audit log</h2>
      <form method="get" className="rounded-card bg-surface border-hairline mt-4 grid gap-2 border p-3 sm:grid-cols-3">
        <label className="text-xs">Action contains<input name="action" defaultValue={params.action ?? ""} className="border-input-border mt-1 min-h-10 w-full rounded-lg border px-2 text-sm" /></label>
        <label className="text-xs">Entity type<input name="entityType" defaultValue={params.entityType ?? ""} className="border-input-border mt-1 min-h-10 w-full rounded-lg border px-2 text-sm" /></label>
        <button className="bg-court-blue text-on-accent min-h-10 self-end rounded-full px-4 text-sm font-bold">Filter audit</button>
      </form>
      <p className="text-muted mt-3 text-sm">{data.total} entries · latest first</p>
      <ul className="mt-3 space-y-3">
        {data.rows.map((row) => (
          <li key={row.id} className="rounded-card bg-surface border-hairline border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{row.action}</strong>
              <time className="text-muted text-xs">{new Date(row.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time>
            </div>
            <p className="text-muted mt-1 text-sm">{row.entityType} · {row.entityId} · actor {row.actorId}</p>
            {(Boolean(row.before) || Boolean(row.after)) && (
              <details className="mt-2 text-xs">
                <summary className="min-h-11 cursor-pointer content-center font-semibold">Change details</summary>
                <pre className="bg-panel overflow-x-auto rounded-lg p-3">{JSON.stringify({ before: row.before, after: row.after }, null, 2)}</pre>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
