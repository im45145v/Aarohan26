import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { getServerEnv } from "@/lib/env";
import { formatMoney } from "@/lib/money";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}

export async function sendReceiptEmail(input: {
  to: string;
  buyerName: string;
  organiserName: string;
  receiptNo: string;
  amountPaise: number;
  eventTitles: string[];
  paidAt?: Date;
  orderStatus: string;
  gstin?: string;
}) {
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.SES_FROM_EMAIL)
    throw new Error("SES region and sender must be configured.");
  if (Boolean(env.APP_AWS_ACCESS_KEY_ID) !== Boolean(env.APP_AWS_SECRET_ACCESS_KEY))
    throw new Error("Both AWS access key fields must be configured together.");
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
  const paidDate = (input.paidAt ?? new Date()).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const eventTitles = input.eventTitles.map((title) => title.trim()).filter(Boolean);
  const itemText = eventTitles.length ? eventTitles.join(", ") : "Aarohan26 registration";
  const safeBuyer = escapeHtml(input.buyerName);
  const safeOrganiser = escapeHtml(input.organiserName);
  const safeReceipt = escapeHtml(input.receiptNo);
  const safeItems = eventTitles.map(escapeHtml).join(", ");
  const gstin = input.gstin ? `\nOrganiser GSTIN: ${input.gstin}` : "";
  const text = [
    `Hi ${input.buyerName},`,
    `Payment receipt ${input.receiptNo}`,
    `Organiser: ${input.organiserName}`,
    `Registration: ${itemText}`,
    `Amount: ${formatMoney(input.amountPaise)}`,
    `Status: ${input.orderStatus === "paid" ? "Payment received" : "Refund status updated"}`,
    `Date (IST): ${paidDate}${gstin}`,
    "Keep this email for your records. This is a payment receipt, not a tax invoice.",
  ].join("\n");
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: env.SES_FROM_EMAIL,
      Destination: { ToAddresses: [input.to] },
      Content: {
        Simple: {
          Subject: { Data: `Aarohan26 receipt ${input.receiptNo}`, Charset: "UTF-8" },
          Body: {
            Text: { Data: text, Charset: "UTF-8" },
            Html: {
              Data: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0e1425"><h1 style="font-size:20px">Payment receipt</h1><p>Hi ${safeBuyer},</p><p><strong>${safeOrganiser}</strong></p><p>Receipt: <strong>${safeReceipt}</strong></p><p>Registration: ${safeItems || "Aarohan26 registration"}</p><p>Amount: <strong>${formatMoney(input.amountPaise)}</strong></p><p>Status: ${input.orderStatus === "paid" ? "Payment received" : "Refund status updated"}</p><p>Date (IST): ${escapeHtml(paidDate)}</p>${input.gstin ? `<p>Organiser GSTIN: ${escapeHtml(input.gstin)}</p>` : ""}<p style="color:#594d73">This is a payment receipt, not a tax invoice.</p></div>`,
              Charset: "UTF-8",
            },
          },
        },
      },
    }),
  );
}

export async function sendTeamPaymentDeadlineNotice(input: {
  to: string;
  captainName: string;
  teamName: string;
  eventTitle: string;
  unpaidCount: number;
}) {
  const env = getServerEnv();
  if (!env.APP_AWS_REGION || !env.SES_FROM_EMAIL)
    throw new Error("SES region and sender must be configured.");
  if (Boolean(env.APP_AWS_ACCESS_KEY_ID) !== Boolean(env.APP_AWS_SECRET_ACCESS_KEY))
    throw new Error("Both AWS access key fields must be configured together.");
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
  const teamName = escapeHtml(input.teamName);
  const eventTitle = escapeHtml(input.eventTitle);
  const captainName = escapeHtml(input.captainName);
  const text = `Hi ${input.captainName}, ${input.unpaidCount} team member(s) had not paid for ${input.eventTitle} by the registration close. The team hold expired. Sign in to review your team.`;
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: env.SES_FROM_EMAIL,
      Destination: { ToAddresses: [input.to] },
      Content: {
        Simple: {
          Subject: { Data: `Team payment deadline: ${input.eventTitle}`, Charset: "UTF-8" },
          Body: {
            Text: { Data: text, Charset: "UTF-8" },
            Html: {
              Data: `<p>Hi ${captainName},</p><p>${input.unpaidCount} team member(s) had not paid for <strong>${eventTitle}</strong> by the registration close. The seat hold expired for <strong>${teamName}</strong>.</p><p>Sign in to review your team.</p>`,
              Charset: "UTF-8",
            },
          },
        },
      },
    }),
  );
}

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
