import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron-auth";
import { reconcilePendingOrders } from "@/server/payments/settlement";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const result = await reconcilePendingOrders();
    return NextResponse.json(result, {
      status: result.lookupErrors || result.refundErrors || result.missingRegistrations ? 503 : 200,
    });
  } catch {
    return NextResponse.json({ error: "Could not reconcile payments." }, { status: 500 });
  }
}
