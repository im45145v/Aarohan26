import { z } from "zod";

/** Used by standalone scripts; Next.js loads its own environment for the app. */
export async function loadScriptEnv() {
  const { loadEnvConfig } = await import(/* webpackIgnore: true */ "@next/env");
  loadEnvConfig(process.cwd());
}

// Empty strings in .env files (e.g. `KEY=`) count as "not set".
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

const timeZone = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { message: "Unknown IANA time zone" },
);

const boolString = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

/** Variables safe for the browser (NEXT_PUBLIC_ only). */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: optional(z.string()),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: optional(z.string()),
});

/** Server-only variables. Only the app and fest ones are required in step 1. */
export const serverEnvSchema = z.object({
  APP_URL: z.url(),
  FEST_NAME: z.string().min(1),
  FEST_TIMEZONE: timeZone,
  FEST_START_DATE: isoDate,
  FEST_END_DATE: isoDate,
  NEXT_PUBLIC_DEMO: boolString,
  FEST_RECEIPT_PREFIX: optional(z.string().regex(/^[A-Z0-9]{2,8}$/)),
  FEST_GSTIN: optional(z.string().max(32)),
  ALLOW_MOCK_NOW: boolString,

  // The rest stay optional until the step that uses them.
  MONGODB_URI: optional(z.string()), // step 2
  MONGODB_DB: optional(z.string()),
  AUTH_SECRET: optional(z.string()),
  AUTH_TRUST_HOST: optional(z.string()),
  ADMIN_BOOTSTRAP_EMAILS: optional(z.string()),
  OTP_TTL_MINUTES: optional(z.coerce.number().int().positive()),
  APP_AWS_REGION: optional(z.string()),
  APP_AWS_ACCESS_KEY_ID: optional(z.string()),
  APP_AWS_SECRET_ACCESS_KEY: optional(z.string()),
  SES_FROM_EMAIL: optional(z.string()),
  // Local SES-compatible test endpoint, accepted only on loopback and outside production.
  DEV_SES_ENDPOINT: optional(
    z.url().refine((value) => {
      const url = new URL(value);
      return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    }, "Development SES endpoint must be a loopback HTTP URL"),
  ),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  S3_BUCKET_UPLOADS: optional(z.string()),
  S3_BUCKET_CERTIFICATES: optional(z.string()),
  RAZORPAY_KEY_SECRET: optional(z.string()),
  RAZORPAY_WEBHOOK_SECRET: optional(z.string()),
  PAYMENT_PROVIDER: optional(z.enum(["manual-upi", "razorpay", "stub"])),
  SEAT_HOLD_MINUTES: optional(z.coerce.number().int().positive()),
  ABLY_API_KEY: optional(z.string()),
  VAPID_PRIVATE_KEY: optional(z.string()),
  VAPID_SUBJECT: optional(z.string()),
  CRON_SECRET: optional(z.string()),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function format(error: z.ZodError): string {
  return error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
}

let publicEnv: PublicEnv | undefined;
let serverEnv: ServerEnv | undefined;

export function getPublicEnv(): PublicEnv {
  if (publicEnv) return publicEnv;
  // Literal accesses are required so Next.js can inline NEXT_PUBLIC_ values into the client bundle.
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  });
  if (!parsed.success) {
    throw new Error(`Invalid public environment (see .env.example):\n${format(parsed.error)}`);
  }
  publicEnv = parsed.data;
  return publicEnv;
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in the browser.");
  }

  if (serverEnv) return serverEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment (see .env.example):\n${format(parsed.error)}`);
  }

  serverEnv = parsed.data;
  return serverEnv;
}

/** Validate step-specific configuration at the point it is needed. */
export function getAuthEnv() {
  const parsed = serverEnvSchema
    .extend({
      MONGODB_URI: z.string().min(1),
      MONGODB_DB: z.string().min(1),
      AUTH_SECRET: z.string().min(32),
      OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
    })
    .safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid auth environment:\n${format(parsed.error)}`);
  return parsed.data;
}

export function getDatabaseEnv() {
  const parsed = z
    .object({
      MONGODB_URI: z.string().min(1),
      MONGODB_DB: z.string().min(1),
    })
    .safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid database environment:\n${format(parsed.error)}`);
  return parsed.data;
}

export function getPaymentsEnv() {
  const parsed = serverEnvSchema
    .extend({
      MONGODB_URI: z.string().min(1),
      MONGODB_DB: z.string().min(1),
      NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().min(1),
      RAZORPAY_KEY_SECRET: z.string().min(1),
      RAZORPAY_WEBHOOK_SECRET: z.string().min(1),
      PAYMENT_PROVIDER: z.enum(["manual-upi", "razorpay", "stub"]).optional(),
    })
    .safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid payments environment:\n${format(parsed.error)}`);
  if (!parsed.data.PAYMENT_PROVIDER && parsed.data.NODE_ENV === "production")
    throw new Error("PAYMENT_PROVIDER must be explicitly configured in production.");
  return parsed.data;
}
