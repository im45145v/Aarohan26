import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { verifyCheckoutHint } from "@/server/payments/checkout";
import { Order } from "@/models/Order";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ valid: false }, { status: 400 });
  }
  const valid = await verifyCheckoutHint(user, id, input);
  // This is a UI hint only. Captured state still comes from webhooks/reconciliation.
  const order = await Order.findOne({ _id: id, userId: user.id }).select("status").lean();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  return NextResponse.json({ valid, status: order.status });
}
