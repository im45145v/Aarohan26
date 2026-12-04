---
name: event-payments
description: Payment architecture for registration fees, built provider-agnostic so Razorpay or UPI can be plugged in later. Use whenever touching fees, orders, checkout, payment status, webhooks, receipts, refunds, Razorpay, UPI, GST invoices or reconciliation, or when a registration needs a "paid" state.
---

# Payments (provider decided later)

No gateway is chosen yet (maybe Razorpay, maybe plain UPI). Build the seam now, integrate later.

## Architecture
- `PaymentProvider` interface: `createOrder(registrationIds, amount)`, `verify(payload)`, `handleWebhook(req)`, `refund(paymentId, amount)`. Implementations: `ManualUpiProvider` (show UPI id/QR, user submits transaction reference, finance admin verifies), `RazorpayProvider` (add later), `StubProvider` (dev/demo, never enabled in production).
- Pick the provider with `PAYMENT_PROVIDER` env var. Default `manual-upi` or `stub`; fail closed if unset in production.
- Amounts in paise (integers). GST computed server-side from config; store base, tax and total separately.
- Tables: Order, Payment, PaymentEvent (append-only log). A registration becomes `paid` only through server-side verification, never from the client redirect.

## Rules
- Webhooks: verify signature, idempotent by event id, return 200 fast.
- Never store card/UPI credentials. Secrets only in env vars; `.env.example` lists names only.
- Manual UPI flow: user submits reference + optional screenshot; status `pending-verification`; only roles with `payments:verify` may confirm or reject (see `event-roles-auth`).
- Receipts/invoices are generated only after confirmation. Refund and cancel flows require `payments:refund` and are audit-logged.
- Money paths need Vitest tests: amount calculation, idempotent webhook, state transitions, permission checks.
