import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { z } from "zod";

const secretsSchema = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  ADMIN_BOOTSTRAP_EMAILS: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  ABLY_API_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  CRON_SECRET: z.string().regex(/^[\x21-\x7e]+$/).optional(),
}).strict();

export async function loadRuntimeSecrets(
  arn: string,
  environment: Record<string, string | undefined>,
  getSecret: (arn: string) => Promise<string | undefined>,
) {
  let value: string | undefined;
  try {
    value = await getSecret(arn);
  } catch {
    throw new Error("Runtime secret retrieval failed.");
  }
  if (!value) throw new Error("Runtime secret is missing.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Runtime secret must contain a JSON object.");
  }
  const result = secretsSchema.safeParse(parsed);
  if (!result.success) throw new Error("Runtime secret has invalid or unexpected fields.");
  for (const key of secretsSchema.keyof().options) {
    const secret = result.data[key];
    if (secret === undefined) delete environment[key];
    else environment[key] = secret;
  }
}

export async function initializeRuntimeSecrets(arn: string) {
  const client = new SecretsManagerClient({ region: process.env.APP_AWS_REGION });
  await loadRuntimeSecrets(
    arn,
    process.env,
    async (secretId) => (await client.send(new GetSecretValueCommand({ SecretId: secretId }))).SecretString,
  );
}
