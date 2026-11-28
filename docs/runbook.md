# Aarohan26 runbook

> Draft: the workflows below require a staging rehearsal before use in production.

## Webhook failing

1. Check the Razorpay dashboard delivery log and app 5xx metrics.
2. Verify only the raw-body HMAC secret and event id are used.
3. Re-deliver the event once. `/api/webhooks/razorpay` deduplicates event ids.
4. If the order is paid but a registration is missing, inspect the audit trail and use the protected cron reconciliation path. The `/api/orders/<id>/reconcile` route is restricted to the order owner.

## Captured payment has no registration

1. Confirm the Razorpay payment captured and the local order exists.
2. Run reconciliation. Do not ask the customer to pay again.
3. If capacity is exhausted, reconcile will refund or flag the late capture according to the payment state machine.

## Refund stuck

1. Inspect the refund and webhook records.
2. Inspect the existing refund and gateway state before retrying. Do not create a second refund unless the payment owner has verified that it is safe.
3. Ask the payment owner to verify the Razorpay refund status. Never mark it processed without a webhook or gateway confirmation.

## Revoke a role

Use `/staff/admin/roles`, revoke the grant, and verify the role matrix. For an emergency, disable the account or revoke all grants and then force sign-out. Scanner manifests are owner-bound and the next sync rejects a revoked grant.

## SES rate limited or sandboxed

Pause OTP retries, confirm SES quota and DNS identity, verify recipients while sandboxed, and check CloudWatch. Resend one code only after the user cooldown.

## Restore

Restore Atlas to a named scratch cluster, validate the database name and TLS connection, run smoke queries and `/api/health`, then schedule a maintenance window for cutover. Never restore live payment records into a second public cluster.
