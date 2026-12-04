import { notFound } from "next/navigation";
import { formatMoney } from "@/lib/money";
import { getServerEnv } from "@/lib/env";
import { currentUser } from "@/server/current-user";
import { getReceiptForUser } from "@/server/payments/receipts";
import { PrintReceiptButton } from "@/components/payments/print-receipt-button";
import { FestSettings } from "@/models/FestSettings";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) notFound();
  const { id } = await params;
  const receipt = await getReceiptForUser(user.id, id);
  if (!receipt) notFound();
  const env = getServerEnv();
  const settings = await FestSettings.findById("fest").select("name organiserName").lean();
  const date = receipt.paidAt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const refunded = receipt.amountRefundedPaise > 0;
  return (
    <article className="print-light bg-surface mx-auto max-w-[720px] rounded-hero border p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-muted text-xs font-semibold uppercase">Payment receipt</p>
          <h1 className="mt-1 text-xl font-bold">
            {settings?.organiserName ?? settings?.name ?? env.FEST_NAME}
          </h1>
          <p className="text-muted mt-1 text-sm">Receipt {receipt.receiptNo}</p>
        </div>
        <PrintReceiptButton />
      </div>
      <dl className="mt-6 grid gap-3 border-y py-5 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Registration</dt>
          <dd className="mt-1 font-semibold">{receipt.eventTitles.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-muted">Payment date (IST)</dt>
          <dd className="mt-1 font-semibold">{date}</dd>
        </div>
        <div>
          <dt className="text-muted">Payment method</dt>
          <dd className="mt-1 font-semibold">{receipt.paymentMethodLabel}</dd>
        </div>
        <div>
          <dt className="text-muted">Payment status</dt>
          <dd className="mt-1 font-semibold">
            {refunded ? (receipt.status === "refunded" ? "Refunded" : "Partially refunded") : "Paid"}
          </dd>
        </div>
      </dl>
      <div className="mt-5 flex items-center justify-between gap-4">
        <span className="font-semibold">Amount paid</span>
        <span className="text-lg font-bold">{formatMoney(receipt.amountPaise)}</span>
      </div>
      {refunded && (
        <div className="text-muted mt-2 flex items-center justify-between gap-4 text-sm">
          <span>Refund initiated/processed</span>
          <span>{formatMoney(receipt.amountRefundedPaise)}</span>
        </div>
      )}
      {env.FEST_GSTIN && (
        <p className="text-muted mt-5 text-sm">Organiser GSTIN: {env.FEST_GSTIN}</p>
      )}
      <p className="text-muted mt-5 text-xs">
        This is a payment receipt, not a tax invoice. No tax rate or tax treatment is represented here.
      </p>
    </article>
  );
}
