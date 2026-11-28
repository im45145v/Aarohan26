import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { getServerEnv } from "@/lib/env";

export async function sendOtpEmail(email: string, code: string, ttlMinutes: number) {
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.SES_FROM_EMAIL)
    throw new Error("SES region and sender must be configured.");
  if (Boolean(env.APP_AWS_ACCESS_KEY_ID) !== Boolean(env.APP_AWS_SECRET_ACCESS_KEY)) {
    throw new Error("Both AWS access key fields must be configured together.");
  }
  if (env.DEV_SES_ENDPOINT && env.NODE_ENV === "production")
    throw new Error("Development SES endpoint is not allowed in production.");
  const client = new SESv2Client({
    region: env.APP_AWS_REGION,
    ...(env.DEV_SES_ENDPOINT ? { endpoint: env.DEV_SES_ENDPOINT } : {}),
    ...(env.APP_AWS_ACCESS_KEY_ID && env.APP_AWS_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: env.APP_AWS_ACCESS_KEY_ID,
            secretAccessKey: env.APP_AWS_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });
  const text = `Your Aarohan26 sign-in code is ${code}. It expires in ${ttlMinutes} minutes. If you did not request it, ignore this email.`;
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: env.SES_FROM_EMAIL,
      Destination: { ToAddresses: [email] },
      Content: {
        Simple: {
          Subject: { Data: "Your Aarohan26 sign-in code", Charset: "UTF-8" },
          Body: {
            Text: { Data: text, Charset: "UTF-8" },
            Html: {
              Data: `<p>Your Aarohan26 sign-in code is <strong>${code}</strong>.</p><p>It expires in ${ttlMinutes} minutes. If you did not request it, ignore this email.</p>`,
              Charset: "UTF-8",
            },
          },
        },
      },
    }),
  );
}
