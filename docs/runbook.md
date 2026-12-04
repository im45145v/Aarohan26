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

## Certificate issuance stuck

1. Confirm the event is closed or archived and the certificate route is called with the event manager or admin account.
2. Re-run issuance. MongoDB's unique `(userId, eventId, kind)` index and stable S3 keys make retries idempotent.
3. If S3 succeeds but database creation fails, re-run; the upload is overwritten with the same private key.
4. Revoke an issued certificate by deleting the Certificate row only through an approved maintenance script, then rotate or remove the public verification code. Do not expose user phone numbers or ID documents.

## 360px and offline checks

1. Start the production server with staging environment values.
2. Open `/scores`, `/map`, `/me/tickets`, `/offline` and `/offline/scan` at 360px.
3. Disable the network after the shell loads and hard-refresh the precached shell routes. Confirm cached scores/map/tickets show honest freshness and no personalized HTML is cached.
4. Re-enable the network and verify Ably/polling recovery, manifest sync and check-in queue sync.

## Production go-live checklist

| Named owner and contact | Check | Target date |
| --- | --- | --- |
| TBD (AWS) | Amplify staging and production branches deployed | TBD |
| TBD (AWS) | Secrets Manager, IAM, SES, S3 and Atlas configured | TBD |
| TBD (Scheduler) | Four cron schedules firing and DLQs empty | TBD |
| TBD (Finance/Razorpay) | Test and live webhooks, ₹1-₹10 capture/refund rehearsal | TBD |
| TBD (Security) | CSP enforced after staging report-only review | TBD |
| TBD (QA) | 360px, slow-3G, offline, 300-VU staging load and restore rehearsal | TBD |

Before any launch, replace each TBD with a named person, a monitored contact
method and a calendar date. Do not treat role labels in this draft as an
on-call roster.

## Local verification commands

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
SMOKE_ORIGIN=https://staging.example pnpm smoke
LOAD_CHECK_ORIGIN=https://staging.example LOAD_CHECK_USERS=300 LOAD_CHECK_CONCURRENCY=25 pnpm staging-load-check
```

The smoke script accepts only staging HTTPS or loopback HTTP. The catalog load
check refuses non-HTTPS origins and must never be pointed at production or live
Razorpay credentials. A staging registration-opening check must also verify
`confirmedCount + heldCount <= capacity` in MongoDB.
