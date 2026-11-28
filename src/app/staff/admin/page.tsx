import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";

const cards = [
  ["Roles", "Assign or revoke scoped staff grants; each change is audited.", "/staff/admin/roles"],
  ["Registrations", "Search registrations, filter state and inspect a participant detail.", "/staff/admin/registrations"],
  ["Finance", "Review captured totals, refunds, pending orders and request refunds.", "/staff/admin/finance"],
  ["Audit log", "Review sensitive changes and exports.", "/staff/admin/audit"],
  ["Fest configuration", "Manage colleges, sports, venues, events and fest settings.", "/staff/admin/config"],
];

export default async function AdminDashboard() {
  const user = await currentUser();
  if (!user || !can(user, "role:assign")) notFound();
  return (
    <section>
      <h2 className="text-xl font-bold">Admin workspace</h2>
      <p className="text-muted mt-1 text-sm">Money, roles and sensitive exports are restricted to admins and written to the audit log.</p>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {cards.map(([title, copy, href]) => (
          <Link key={href} href={href} className="rounded-card bg-surface border-hairline hover:border-accent/40 border p-5">
            <h3 className="font-bold">{title}</h3>
            <p className="text-muted mt-1 text-sm">{copy}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
