# AWS Amplify deployment

> **The framework version is compatible; deployment is not signed off.** The app
> now uses Next.js 15.5.29, within AWS's published managed Amplify SSR support.
> Amplify, SES, S3, Atlas, EventBridge, Secrets Manager, Razorpay live keys,
> staging checks and production sign-off still require the human owner.

## Staging and production

- Staging branch: `staging`; Razorpay Test keys; `ALLOW_MOCK_NOW=true`.
- Production branch: `main`; Razorpay live keys; `ALLOW_MOCK_NOW=false`.
- Build Node: `>=20.12`, pnpm 10. Amplify does not automatically expose build environment variables to the SSR runtime. The build writes only an explicit non-secret allowlist to `.env.production`, following the [Amplify SSR environment guide](https://docs.aws.amazon.com/amplify/hosting/userguide/ssr-environment-variables.html). Secrets are fetched from Secrets Manager at server startup using the compute role; they are not written to build artifacts.
- **Hosting compatibility:** the app uses Next.js 15.5.29, within AWS's [published managed SSR support](https://docs.aws.amazon.com/amplify/hosting/userguide/ssr-amplify-support.html) for versions 12 through 15. The current build uses Next.js's default webpack behavior; verify the actual Amplify compute build, runtime secrets, supported framework features and staging checks before production.
- The build installs development dependencies even when `NODE_ENV=production`,
  because the build-time authorization inventory guard uses Vitest and TypeScript.
- AWS region: `ap-south-1`. Do not create secrets in `amplify.yml` or the repository.

## AWS setup

1. Create an Amplify app connected to the repository and add both branches.
2. Create a DNS/custom domain and HTTPS certificate. Staging may use the Amplify domain.
3. In AWS SES, verify the sending domain and `SES_FROM_EMAIL`, add DKIM/SPF, request production access, and keep staging recipients verified while in sandbox.
4. Create `aarohan26-uploads-*` and `aarohan26-certificates-*` private buckets. Enable Block Public Access and default SSE-S3 (or SSE-KMS if the matching KMS permissions are added). Configure a lifecycle rule for unattached temporary uploads; the retention script separately deletes attached ID uploads after the configured fest-retention period.
5. Configure uploads-bucket CORS for the app origins with `PUT`, `Content-Type`, `Content-Length` and checksum headers. Certificate objects never need public CORS.
6. Attach a branch-scoped Amplify SSR compute role. The following is a template for the role's permissions policy; replace the placeholders and remove any statement for a service the branch does not use:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "SendTransactionalEmail",
         "Effect": "Allow",
         "Action": "ses:SendEmail",
         "Resource": "arn:aws:ses:ap-south-1:<ACCOUNT_ID>:identity/<VERIFIED_DOMAIN>"
       },
       {
         "Sid": "UploadAndReadPrivateIdDocuments",
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::<UPLOADS_BUCKET>/uploads/*"
       },
       {
         "Sid": "ReadAndWritePrivateCertificates",
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject"],
         "Resource": "arn:aws:s3:::<CERTIFICATES_BUCKET>/certificates/*"
       },
       {
         "Sid": "ReadThisEnvironmentRuntimeSecret",
         "Effect": "Allow",
         "Action": "secretsmanager:GetSecretValue",
         "Resource": "arn:aws:secretsmanager:ap-south-1:<ACCOUNT_ID>:secret:aarohan26/<ENVIRONMENT>-*"
       }
     ]
   }
   ```

   `s3:DeleteObject` is limited to ID-upload objects because upload replacement,
   account deletion and retention remove those objects; certificate objects are
   not deleted by the app. Do not grant `s3:ListBucket`. If using customer-managed
   KMS keys, grant only the required key actions on that key and constrain them
   with the relevant encryption context. Do not put static AWS access keys in
   Amplify variables. See the [Amplify SSR compute role guidance](https://docs.aws.amazon.com/amplify/latest/userguide/amplify-SSR-compute-role.html).
7. Create a MongoDB Atlas cluster in `ap-south-1` (paid tier for backups). Use a least-privilege database user, TLS and a strong random password. Atlas IP access lists are address/range based; do not assume Amplify SSR has a stable egress IP. Before production, choose and document a verified connectivity design: supported private connectivity for the selected Amplify/Atlas tiers, or a controlled fixed-egress proxy/NAT path. If neither is available, treat a broad Atlas allow-list as an explicit security exception requiring owner approval; do not silently use `0.0.0.0/0`.
8. Create a separate Secrets Manager JSON secret per environment with required
   `MONGODB_URI`, `MONGODB_DB` and `AUTH_SECRET` fields. Add
   `ADMIN_BOOTSTRAP_EMAILS`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
   `ABLY_API_KEY`, `VAPID_PRIVATE_KEY` and `CRON_SECRET` when configured. Unknown
   fields are rejected. Set only `APP_SECRETS_ARN` and non-secret settings from
   `.env.example` in Amplify build variables; never put the secret JSON, AWS
   access keys or other credentials there. Amplify reserves `AWS*` names, so
   application settings use `APP_AWS_*`. `APP_SECRETS_ARN` must be set or the
   Amplify build fails.

The secret is read once per server instance before server code handles requests.
In a local production-server test an invalid secret caused the Auth.js endpoint
to return HTTP 500; the actual Amplify startup and failure behavior still needs
staging verification. Secret
rotation requires replacing the secret and restarting/redeploying all SSR
instances; coordinate `AUTH_SECRET` and `CRON_SECRET` rotation to avoid breaking
sessions or scheduled jobs. Validate this behavior in staging, including a
failed secret read. Never grant the build role access merely to retrieve these
runtime secrets.

The retention utility is dry-run by default. After the fest-retention date, an
authorised operator can run `pnpm retention -- --execute` from a protected
operations environment with the correct database settings and upload-bucket
permissions. Review the dry-run counts first. The operation is resumable: S3
deletes are idempotent and database fields are unset only if they still match
the values read for that record, so concurrent profile changes are preserved.
Chat-body anonymisation remains disabled unless
`RETENTION_ANONYMIZE_CHAT=true` is explicitly configured.

Before deploying the community-channel unique index, inspect existing
`announcements` and `poc` channels for duplicates. Reconcile any duplicate
channels and their messages deliberately with the organisers; index creation
fails until duplicates are resolved. Do not delete channel history automatically.

## Scheduled jobs

EventBridge Scheduler invokes the Lambda in `infra/cron-relay.ts`; the Lambda
retrieves `CRON_SECRET` from Secrets Manager at invocation and POSTs to one of
four fixed HTTPS endpoints. Scheduler does not directly POST to arbitrary URLs.
The relay and schedules still require a staging deployment and overlap/retry
verification; do not enable production schedules until those checks pass.

| Job | Schedule |
| --- | --- |
| `expire-holds` | `rate(1 minute)` |
| `reconcile` | `rate(10 minutes)` |
| `reminders` | `rate(1 minute)` |
| `publish-announcements` | `rate(1 minute)` |

For each environment, in `ap-south-1`:

1. Store the same `CRON_SECRET` used by the app as a **plain secret string** in
   Secrets Manager. Use separate secrets for staging and production. Keep the
   value out of shell arguments, Lambda environment variables, Scheduler input,
   logs and build artifacts. Rotating the secret requires updating the app's
   runtime secret as well.
2. Build the function with `pnpm build:cron-relay`, then package it with
   `zip -j dist/cron-relay.zip dist/cron-relay/index.js`. The bundle includes
   the pinned AWS SDK and zod dependencies.
3. Create a Node.js 22 Lambda with handler `index.handler`, timeout 60 seconds,
   and environment variables `APP_ORIGIN` (the environment's HTTPS origin,
   without a path) and `CRON_SECRET_ARN` (the secret ARN). Upload the zip. Grant
   its execution role `secretsmanager:GetSecretValue` only for that secret,
   CloudWatch Logs write access for its log group, and, for a customer-managed
   Secrets Manager key, the required `kms:Decrypt` permission on that key.
4. Create two encrypted standard SQS queues: one Scheduler DLQ for failed
   invocations, and one Lambda asynchronous on-failure destination for accepted
   invocations that fail during execution. Grant the corresponding execution
   roles `sqs:SendMessage` only on their queue ARNs, plus KMS permissions if
   customer-managed encryption keys are used. Configure Lambda asynchronous
   retries and its on-failure destination. Scheduler delivery success only
   means Lambda accepted the invocation, not that the HTTP job succeeded.
5. Create a Scheduler group per environment and a Scheduler execution role
   trusted by `scheduler.amazonaws.com`. Restrict trust with
   `aws:SourceAccount` and `aws:SourceArn` set to the **schedule-group ARN**,
   as in [AWS's confused-deputy guidance](https://docs.aws.amazon.com/scheduler/latest/UserGuide/cross-service-confused-deputy-prevention.html).
   Grant `lambda:InvokeFunction` only on the relay function and `sqs:SendMessage`
   only on the Scheduler DLQ.
6. Create the four schedules above with flexible time window **off**, the relay
   Lambda target, the execution role and Scheduler DLQ. Set each target input
   respectively to `{"job":"expire-holds"}`, `{"job":"reconcile"}`,
   `{"job":"reminders"}`, or `{"job":"publish-announcements"}`. Configure
   bounded retries and event age for the environment's operational needs.
7. Alarm on Lambda errors, throttles and `DestinationDeliveryFailures`, Scheduler
   target failures, and visible messages in both DLQs. The reconciliation route
   returns 503 for gateway lookup/refund errors or missing registrations and
   logs aggregate counts, without gateway responses or customer data. Test
   invalid secrets, a failed endpoint, a retry, and overlapping runs in staging.

The relay performs a fresh Secrets Manager read per invocation; this supports
rotation but incurs Secrets Manager API charges. Restrict its egress and protect
the secret and queue data using least-privilege IAM, encryption and CloudTrail.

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

Set `CSP_REPORT_ONLY=true` in staging and `false` in production. Review the browser
console for violations in staging and validate vendor origins before enforcing the
policy. The required per-route rate-limit and authorization audit is not yet complete.
