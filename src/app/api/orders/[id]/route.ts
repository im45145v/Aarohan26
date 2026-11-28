import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { currentUser } from "@/server/current-user";
import { Order } from "@/models/Order";
import { Registration } from "@/models/Registration";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  await connectDb();
  const order = await Order.findOne({ _id: id, userId: user.id })
    .select("status totalPaise expiresAt receiptNo amountRefundedPaise registrationIds")
    .lean();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const registrations = await Registration.find({ _id: { $in: order.registrationIds } })
    .select("status")
    .lean();
  const allConfirmed =
    registrations.length > 0 && registrations.every((registration) => registration.status === "confirmed");
  const someRefunded = registrations.some((registration) => registration.status === "refunded");
  const status =
    order.status === "paid" && !allConfirmed
      ? "payment_received_pending_team"
      : someRefunded
        ? "refunded"
        : order.status;
  return NextResponse.json({
    orderId: String(order._id),
    status,
    amountPaise: order.totalPaise,
    expiresAt: order.expiresAt?.toISOString(),
    receiptNo: order.receiptNo,
    amountRefundedPaise: order.amountRefundedPaise ?? 0,
  });
}
