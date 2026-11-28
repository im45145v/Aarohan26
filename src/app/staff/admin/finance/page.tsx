import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { formatMoney } from "@/lib/money";
import { RefundForm } from "@/components/staff/refund-form";
import { currentUser } from "@/server/current-user";
import { getAdminFinance } from "@/server/staff";

export default async function AdminFinancePage() {
  const user = await currentUser();
  if (!user || !can(user, "finance:read")) notFound();
  const data = await getAdminFinance(user);
  const totals = [
    ["Gross captured", data.grossPaise],
    ["Refunds processed", data.refundsPaise],
    ["Net", data.netPaise],
  ] as const;
  return (
    <section>
      <h2 className="text-xl font-bold">Finance</h2>
      <p className="text-muted mt-1 text-sm">Data snapshot: {new Date(data.refreshedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST. Revenue is based on captured payments and processed refunds.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map(([label, amount]) => (
          <article key={label} className="rounded-card bg-surface border-hairline border p-4">
            <p className="text-muted text-sm">{label}</p>
            <p className="mt-1 text-xl font-bold">{formatMoney(amount)}</p>
          </article>
        ))}
        <article className="rounded-card bg-surface border-hairline border p-4"><p className="text-muted text-sm">Pending orders</p><p className="mt-1 text-xl font-bold">{data.pendingOrders}</p></article>
        <article className="rounded-card bg-surface border-hairline border p-4"><p className="text-muted text-sm">Failed orders</p><p className="mt-1 text-xl font-bold">{data.failedOrders}</p></article>
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-bold">Revenue by event</h3>
          <ul className="mt-2 space-y-2">
            {data.byEvent.map((item) => <li key={item.event} className="rounded-card bg-surface border-hairline flex flex-wrap justify-between gap-2 border p-3 text-sm"><span>{item.event}</span><span>{formatMoney(item.gross - item.refunds)} net</span></li>)}
          </ul>
        </div>
        <div>
          <h3 className="font-bold">Revenue by college</h3>
          <ul className="mt-2 space-y-2">
            {data.byCollege.map((item) => <li key={item.college} className="rounded-card bg-surface border-hairline flex flex-wrap justify-between gap-2 border p-3 text-sm"><span>{item.college}</span><span>{formatMoney(item.gross - item.refunds)} net</span></li>)}
          </ul>
        </div>
      </div>
      <section className="mt-8">
        <h3 className="font-bold">Recent paid orders · refunds</h3>
        <p className="text-muted mt-1 text-sm">Refund requests use the Step 5 endpoint; the payment webhook remains the source of truth for completion.</p>
        <ul className="mt-3 space-y-3">
          {data.recentOrders.map((order) => (
            <li key={order.id} className="rounded-card bg-surface border-hairline border p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{order.eventTitles.join(", ")}</strong>
                <span className="text-muted text-sm">{order.status.replaceAll("_", " ")}</span>
              </div>
              <p className="text-muted mt-1 text-sm">{order.buyer.name} · {order.buyer.email}</p>
              <p className="mt-1 text-sm">Total {formatMoney(order.totalPaise)} · processed refunds {formatMoney(order.refundedPaise)} · pending {formatMoney(order.pendingRefundPaise)}</p>
              <RefundForm order={order} />
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
