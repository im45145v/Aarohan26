# AWS Amplify deployment

## Staging and production

- Staging branch: `staging`; Razorpay Test keys; `ALLOW_MOCK_NOW=true`.
- Production branch: `main`; Razorpay live keys; `ALLOW_MOCK_NOW=false`.
- Build Node: `>=20.9`, pnpm 10. Amplify stores the SSR runtime variables in the Amplify console and in the build environment. Rebuild after environment changes.
- AWS region: `ap-south-1`. Do not create secrets in `amplify.yml` or the repository.

## AWS setup

1. Create an Amplify app connected to the repository and add both branches.
2. Create a DNS/custom domain and HTTPS certificate. Staging may use the Amplify domain.
3. In AWS SES, verify the sending domain and `SES_FROM_EMAIL`, add DKIM/SPF, request production access, and keep staging recipients verified while in sandbox.
4. Create `aarohan26-uploads-*` and `aarohan26-certificates-*` private buckets. Enable Block Public Access, SSE-S3/SSE-KMS, and lifecycle cleanup for unattached uploads after the configured fest-retention period.
5. Configure uploads-bucket CORS for the app origins with `PUT`, `Content-Type`, `Content-Length` and checksum headers. Certificate objects never need public CORS.
6. Attach an Amplify compute role with only:
   - `ses:SendEmail` on the verified identity ARN
   - `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` on the uploads and certificates bucket ARNs
7. Create a MongoDB Atlas cluster in `ap-south-1` (paid tier for backups). Use a least-privilege database user, TLS and a strong random password. Amplify has changing egress addresses: prefer a private-connectivity option when available; otherwise document the Atlas network policy trade-off and restrict to required networks rather than `0.0.0.0/0`.
8. Set staging and production secrets in the Amplify console using `APP_AWS_*` naming. Never use reserved `AWS*` names or access keys in production.

## Scheduled jobs

Create four EventBridge Scheduler schedules targeting `POST https://<app-origin>/api/cron/<job>`:

| Job | Schedule |
| --- | --- |
| `expire-holds` | `rate(1 minute)` |
| `reconcile` | `rate(10 minutes)` |
| `reminders` | `rate(1 minute)` |
| `publish-announcements` | `rate(1 minute)` |

Set header `x-cron-secret: ${CRON_SECRET}`. Scheduler delivery overlap is safe because the routes are idempotent.

## Razorpay go-live

1. Use Test keys and a staging webhook before launch.
2. Configure `/api/webhooks/razorpay` for `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed` and `order.paid`.
3. Verify the live webhook secret, run the Razorpay checklist, and test one real ₹1-₹10 payment and refund on production.
4. Confirm one webhook record, one registration, one receipt and one refund record before normal traffic.

## Smoke and load

- Smoke `/api/health`, sign-in, catalog, free registration, offline Scores, ticket and map.
- Run load tests only against staging. Use a few hundred virtual users for registration-opening moment and verify `confirmedCount + heldCount <= capacity`.
- Run Playwright at 360px and slow 3G. The offline sweep hard-loads shell routes with network disabled.

## Security

Staging begins with CSP report-only. Fix violations, then production switches to the enforced CSP in `next.config.ts`. Every cron, OTP, upload, chat, checkout and scan route uses server-side limits and scoped authorization.
