"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/money";

export function RefundForm({
  order,
}: {
  order: { id: string; remainingRefundablePaise: number; eventTitles: string[] };
}) {
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (order.remainingRefundablePaise <= 0) return <span className="text-muted text-xs">No refund balance</span>;

  async function refund() {
    const amountPaise = amount.trim() ? Number(amount) : undefined;
    if (!reason.trim()) return setMessage("A reason is required.");
    if (amountPaise !== undefined && (!Number.isSafeInteger(amountPaise) || amountPaise < 1 || amountPaise > order.remainingRefundablePaise))
      return setMessage("Enter a valid amount in paise within the refundable balance.");
    if (!window.confirm(`Start a refund of ${formatMoney(amountPaise ?? order.remainingRefundablePaise)}?`))
      return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/orders/${order.id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(amountPaise !== undefined ? { amountPaise } : {}),
          reason: reason.trim(),
          idempotencyKey: crypto.randomUUID().replaceAll("-", ""),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Refund could not be started.");
      setMessage(`Refund requested: ${formatMoney(result.amountPaise)} · ${result.status}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refund could not be started.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-2">
      <p className="text-sm">Available to refund: <strong>{formatMoney(order.remainingRefundablePaise)}</strong></p>
      <label className="block text-xs">
        Partial amount in paise (optional; blank refunds full balance)
        <input
          inputMode="numeric"
          className="border-input-border mt-1 min-h-10 w-full rounded-lg border px-2"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder={String(order.remainingRefundablePaise)}
        />
      </label>
      <label className="block text-xs">
        Reason
        <input
          className="border-input-border mt-1 min-h-10 w-full rounded-lg border px-2"
          value={reason}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="border-hairline bg-surface min-h-10 rounded-full border px-4 text-sm font-semibold"
        disabled={busy}
        onClick={() => void refund()}
      >
        {busy ? "Starting…" : "Request refund"}
      </button>
      {message && <p role="status" className="text-xs">{message}</p>}
    </div>
  );
}
