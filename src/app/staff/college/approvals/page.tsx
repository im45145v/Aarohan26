import { notFound } from "next/navigation";
import { ApprovalActions } from "@/components/staff/approval-actions";
import { currentUser } from "@/server/current-user";
import { listCollegeApprovalQueue } from "@/server/staff";

export default async function CollegeApprovalsPage() {
  const user = await currentUser();
  if (!user) notFound();
  const queue = await listCollegeApprovalQueue(user);
  return (
    <section>
      <h2 className="text-xl font-bold">College approval queue</h2>
      <p className="text-muted mt-1 text-sm">Only entries for events with “College approval required” enabled appear here. Decisions are audited.</p>
      {queue.length === 0 && <p className="text-muted mt-4 text-sm">Nothing is waiting for approval.</p>}
      <ul className="mt-4 space-y-3">
        {queue.map((item) => (
          <li key={`${item.kind}-${item.id}`} className="rounded-card bg-surface border-hairline border p-4">
            <p className="text-accent text-xs font-bold uppercase">{item.kind}</p>
            <h3 className="mt-1 font-bold">{item.name}</h3>
            <p className="text-muted text-sm">{item.event}{"email" in item && item.email ? ` · ${item.email}` : ""}</p>
            {"members" in item && item.members.length > 0 && (
              <p className="mt-2 text-sm">{item.members.map((member) => `${member.name}${member.email ? ` (${member.email})` : ""}`).join(" · ")}</p>
            )}
            {"note" in item && item.note && <p className="text-muted mt-2 text-sm">Previous note: {item.note}</p>}
            <ApprovalActions kind={item.kind} id={item.id} />
          </li>
        ))}
      </ul>
    </section>
  );
}
