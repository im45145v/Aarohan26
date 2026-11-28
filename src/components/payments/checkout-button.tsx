"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";

type Props = {
  registrationId?: string;
  teamId?: string;
  label: string;
};

type CheckoutResponse = {
  orderId: string;
  status: string;
  amountPaise: number;
  expiresAt?: string;
  gatewayOrderId?: string;
  keyId?: string;
  alreadyPaid?: boolean;
  receiptNo?: string;
};

type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme: { color: string };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void };
};
type RazorpayInstance = {
  open(): void;
  on(event: "payment.failed", callback: () => void): void;
};
type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance;
declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const scriptUrl = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function CheckoutButton({ registrationId, teamId, label }: Props) {
  const subject = useMemo(() => (teamId ? `team:${teamId}` : `registration:${registrationId}`), [registrationId, teamId]);
  const storageKey = `aarohan26:checkout:${subject}`;
  const [order, setOrder] = useState<CheckoutResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(true);

  const updateStatus = useCallback(async (orderId: string) => {
    const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
    if (!response.ok) return null;
    const next = (await response.json()) as CheckoutResponse;
    setOrder((current) => ({ ...current, ...next }));
    return next;
  }, []);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const recovery = window.setTimeout(() => {
      const stored = localStorage.getItem(`${storageKey}:order`);
      const savedKey = localStorage.getItem(`${storageKey}:key`);
      if (stored) void updateStatus(stored);
      else if (savedKey) {
        // Recover a request interrupted after its idempotency key was persisted.
        void startCheckout(savedKey, false);
      }
    }, 0);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.clearInterval(timer);
      window.clearTimeout(recovery);
    };
    // The effect intentionally runs once for this registration/team identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, updateStatus]);

  async function startCheckout(key: string, showErrors = true) {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(registrationId ? { registrationId } : {}),
        ...(teamId ? { teamId } : {}),
        idempotencyKey: key,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as CheckoutResponse & { error?: string };
    if (!response.ok) {
      if (showErrors) setMessage(body.error ?? "Checkout could not start.");
      return null;
    }
    setOrder(body);
    localStorage.setItem(`${storageKey}:order`, body.orderId);
    return body;
  }

  async function pollOrder(orderId: string) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const current = await updateStatus(orderId);
      if (
        current &&
        ["confirmed", "paid", "payment_received_pending_team", "refunded", "partially_refunded"].includes(
          current.status,
        )
      )
        return current;
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
    }
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/reconcile`, { method: "POST" }).catch(
      () => undefined,
    );
    return updateStatus(orderId);
  }

  async function pay() {
    if (!online) {
      setMessage("Connect to pay. Your selection is saved.");
      return;
    }
    setBusy(true);
    setMessage("");
    let key = localStorage.getItem(`${storageKey}:key`);
    if (!key || order?.status === "expired" || order?.status === "cancelled" || remaining === 0) {
      key = crypto.randomUUID();
      localStorage.setItem(`${storageKey}:key`, key);
      localStorage.removeItem(`${storageKey}:order`);
    }
    let checkout: CheckoutResponse | null;
    try {
      checkout = await startCheckout(key);
    } catch {
      checkout = null;
      setMessage("Checkout could not start. Your selection is saved; try again.");
    }
    if (!checkout) {
      setBusy(false);
      return;
    }
    if (checkout.alreadyPaid || ["paid", "payment_received_pending_team"].includes(checkout.status)) {
      setMessage("Payment received. Checking your registration status…");
      await updateStatus(checkout.orderId);
      setBusy(false);
      return;
    }
    if (checkout.status === "expired" || checkout.status === "cancelled") {
      setMessage("This payment hold expired. Start a new checkout to try again.");
      setBusy(false);
      return;
    }
    if (!checkout.gatewayOrderId || !checkout.keyId) {
      setMessage("Checkout is being prepared. Try again in a moment.");
      setBusy(false);
      return;
    }
    const loaded = await loadRazorpay();
    if (!loaded || !window.Razorpay) {
      setMessage("Payment checkout could not load. Check your connection and try again.");
      setBusy(false);
      return;
    }
    const checkoutOrder = checkout;
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    const instance = new window.Razorpay({
      key: checkout.keyId,
      amount: checkoutOrder.amountPaise,
      currency: "INR",
      name: "Aarohan26",
      description: label,
      order_id: checkout.gatewayOrderId,
      theme: { color: accent || "#2251d3" },
      handler: async (result) => {
        setMessage("Payment submitted. Confirming with the organiser…");
        await fetch(`/api/orders/${encodeURIComponent(checkoutOrder.orderId)}/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(result),
        }).catch(() => undefined);
        const status = await pollOrder(checkoutOrder.orderId);
        if (status?.status === "confirmed") setMessage("Confirmed. Your registration is ready.");
        else if (status?.status === "payment_received_pending_team")
          setMessage("Payment received. Your team will be confirmed after every member pays.");
        else if (status?.status === "paid")
          setMessage("Payment received. We’re confirming your registration. Do not pay again.");
        else if (status?.status === "refunded" || status?.status === "partially_refunded")
          setMessage("Your payment was refunded. See the receipt for details.");
        else setMessage("We’re confirming your payment. Do not pay again.");
        setBusy(false);
      },
      modal: {
        ondismiss: () => {
          setMessage("Payment not completed. Your hold is still active; you can retry safely.");
          setBusy(false);
        },
      },
    });
    instance.on("payment.failed", () => {
      setMessage("Payment was not completed. You can retry using the same order.");
      setBusy(false);
    });
    instance.open();
  }

  const remaining = order?.expiresAt
    ? Math.max(0, Math.ceil((new Date(order.expiresAt).getTime() - now) / 1000))
    : null;
  const timeLeft = remaining === null ? "" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const status = order?.status;
  const confirmed = status === "confirmed";
  const paymentPendingForTeam = status === "payment_received_pending_team";
  const refunded = status === "refunded" || status === "partially_refunded";
  const expired = status === "expired" || (remaining === 0 && !confirmed && !paymentPendingForTeam);

  return (
    <div className="mt-3 space-y-2">
      {order && (
        <div className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>
            {confirmed
              ? "Confirmed"
              : refunded
                ? "Refunded"
                : paymentPendingForTeam
                  ? "Payment received · waiting for teammates"
                  : status === "failed"
                    ? "Payment failed · retry available"
                    : expired
                      ? "Payment hold expired"
                      : "Pending payment"}
          </span>
          {!expired && remaining !== null && remaining > 0 && <span>Hold: {timeLeft}</span>}
          {order.amountPaise > 0 && <span>{formatMoney(order.amountPaise)}</span>}
        </div>
      )}
      {!confirmed && !paymentPendingForTeam && !refunded && (
        <Button size="sm" disabled={busy || !online} onClick={pay}>
          {busy ? "Opening secure checkout…" : status === "failed" ? "Retry payment" : expired ? "Start again" : "Pay securely"}
        </Button>
      )}
      {!online && <p className="text-offline text-sm">Connect to pay. Your selection is saved.</p>}
      <p className="text-muted text-xs">
        By paying you accept the <Link className="text-accent underline" href="/terms">terms</Link> and <Link className="text-accent underline" href="/refund-policy">refund policy</Link>.
      </p>
      {message && (
        <p role="status" aria-live="polite" className="text-muted text-sm">
          {message}
          {order?.receiptNo && (
            <>
              {" "}
              <Link className="text-accent underline" href={`/orders/${order.orderId}/receipt`}>
                View receipt
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
