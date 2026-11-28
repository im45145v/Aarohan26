import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { z } from "zod";

const jobSchema = z.object({
  job: z.enum(["expire-holds", "reconcile", "reminders", "publish-announcements"]),
}).strict();
const configSchema = z.object({
  APP_ORIGIN: z.url(),
  CRON_SECRET_ARN: z.string().min(1),
});
const secretSchema = z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/);
const secrets = new SecretsManagerClient({});

type Dependencies = {
  getSecret: (arn: string) => Promise<string | undefined>;
  request: typeof fetch;
};

export async function runCronRelay(
  event: unknown,
  environment: { APP_ORIGIN?: string; CRON_SECRET_ARN?: string },
  { getSecret, request }: Dependencies,
) {
  const { job } = jobSchema.parse(event);
  const config = configSchema.parse(environment);
  const origin = new URL(config.APP_ORIGIN);
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("APP_ORIGIN must be an HTTPS origin without a path or credentials.");
  }
  let secret: string | undefined;
  try {
    secret = await getSecret(config.CRON_SECRET_ARN);
  } catch {
    throw new Error("Could not retrieve the cron secret.");
  }
  const parsedSecret = secretSchema.safeParse(secret);
  if (!parsedSecret.success) throw new Error("The cron secret is invalid.");
  let response: Response;
  try {
    response = await request(new URL(`/api/cron/${job}`, origin), {
      method: "POST",
      headers: { "x-cron-secret": parsedSecret.data },
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new Error(`Cron request failed: ${job}.`);
  }
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Cron request failed: ${job}, HTTP ${response.status}.`);
  console.log(JSON.stringify({ event: "cron_relay_succeeded", job, status: response.status }));
  return { job, status: response.status };
}

export const handler = (event: unknown) => runCronRelay(
  event,
  { APP_ORIGIN: process.env.APP_ORIGIN, CRON_SECRET_ARN: process.env.CRON_SECRET_ARN },
  {
    getSecret: async (arn) => (await secrets.send(new GetSecretValueCommand({ SecretId: arn }))).SecretString,
    request: fetch,
  },
);
