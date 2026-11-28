import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { currentUser } from "@/server/current-user";
import { Order } from "@/models/Order";
import { reconcileGatewayOrder } from "@/server/payments/settlement";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  await connectDb();
  const order = await Order.findOne({ _id: id, userId: user.id }).select("gatewayOrderId").lean();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  if (order.gatewayOrderId) await reconcileGatewayOrder(order.gatewayOrderId);
  return NextResponse.json({ ok: true });
}
