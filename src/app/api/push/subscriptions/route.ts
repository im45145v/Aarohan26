import { NextResponse } from "next/server";
import { isIP } from "node:net";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { PushSubscription } from "@/models/PushSubscription";
import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/request-origin";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  announcementsEnabled: z.boolean().default(true),
  remindersEnabled: z.boolean().default(false),
});

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const latest = await PushSubscription.findOne({ userId: user.id })
    .sort({ updatedAt: -1 })
    .select("announcementsEnabled remindersEnabled")
    .lean<{ announcementsEnabled?: boolean; remindersEnabled?: boolean }>();
  return NextResponse.json({
    subscribed: Boolean(latest),
    announcementsEnabled: latest?.announcementsEnabled ?? true,
    remindersEnabled: latest?.remindersEnabled ?? true,
  }, { headers: { "Cache-Control": "no-store, private" } });
}

function isAllowedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const permitted = [
      "fcm.googleapis.com",
      "push.services.mozilla.com",
      "web.push.apple.com",
      "updates.push.services.mozilla.com",
    ];
    return url.protocol === "https:" && !url.username && !url.password && !isIP(host) &&
      permitted.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to enable notifications." }, { status: 401 });
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isAllowedPushEndpoint(parsed.data.endpoint))
    return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  await connectDb();
  try {
    await PushSubscription.updateOne(
      { endpoint: parsed.data.endpoint, userId: user.id },
      {
        $setOnInsert: { userId: user.id },
        $set: {
          keys: parsed.data.keys,
          announcementsEnabled: parsed.data.announcementsEnabled,
          remindersEnabled: parsed.data.remindersEnabled,
          userAgent: request.headers.get("user-agent")?.slice(0, 300),
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000)
      return NextResponse.json({ error: "Push subscription is already in use." }, { status: 409 });
    throw error;
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const parsed = z.object({ endpoint: z.string().url().max(2048) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  await PushSubscription.deleteOne({ userId: user.id, endpoint: parsed.data.endpoint });
  return NextResponse.json({ ok: true });
}
