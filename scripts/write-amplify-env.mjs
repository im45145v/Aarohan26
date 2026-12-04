import { writeFileSync } from "node:fs";

const names = [
  "APP_SECRETS_ARN",
  "APP_URL",
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_RAZORPAY_KEY_ID",
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "FEST_NAME",
  "FEST_TIMEZONE",
  "FEST_START_DATE",
  "FEST_END_DATE",
  "FEST_RECEIPT_PREFIX",
  "FEST_GSTIN",
  "ALLOW_MOCK_NOW",
  "CSP_REPORT_ONLY",
  "AUTH_TRUST_HOST",
  "OTP_TTL_MINUTES",
  "APP_AWS_REGION",
  "SES_FROM_EMAIL",
  "S3_BUCKET_UPLOADS",
  "S3_BUCKET_CERTIFICATES",
  "SEAT_HOLD_MINUTES",
  "VAPID_SUBJECT",
  "RETENTION_DAYS_AFTER_FEST",
  "RETENTION_ANONYMIZE_CHAT",
];
if (!process.env.APP_SECRETS_ARN) throw new Error("APP_SECRETS_ARN is required for Amplify.");
const lines = names.flatMap((name) => {
  const value = process.env[name];
  if (value === undefined || value === "") return [];
  if (/[\r\n$]/.test(value)) throw new Error(`Invalid characters in ${name}.`);
  return [`${name}=${JSON.stringify(value)}`];
});
writeFileSync(".env.production", `${lines.join("\n")}\n`, { flag: "wx", mode: 0o600 });
