import "server-only";
import { connectDb } from "@/lib/db";
import { Order } from "@/models/Order";

export async function getMyReceipts(userId: string) {
  await connectDb();
  const orders = await Order.find({
    userId,
    status: { $in: ["paid", "partially_refunded", "refunded"] },
    receiptNo: { $exists: true },
  })
    .select("receiptNo totalPaise amountRefundedPaise status lines paidAt createdAt paymentMethodLabel")
    .sort({ paidAt: -1, createdAt: -1 })
    .limit(100)
    .lean();
  return orders.map((order) => ({
    id: String(order._id),
    receiptNo: order.receiptNo!,
    amountPaise: order.totalPaise,
    amountRefundedPaise: order.amountRefundedPaise ?? 0,
    status: order.status,
    eventTitles: order.lines.map((line: { eventTitle: string }) => line.eventTitle),
    paidAt: (order.paidAt ?? order.createdAt).toISOString(),
    paymentMethodLabel: order.paymentMethodLabel ?? "Online payment",
  }));
}

export async function getReceiptForUser(userId: string, orderId: string) {
  await connectDb();
  const order = await Order.findOne({
    _id: orderId,
    userId,
    receiptNo: { $exists: true },
    status: { $in: ["paid", "partially_refunded", "refunded"] },
  })
    .select("receiptNo totalPaise amountRefundedPaise status lines paidAt createdAt paymentMethodLabel")
    .lean();
  if (!order) return null;
  return {
    id: String(order._id),
    receiptNo: order.receiptNo!,
    amountPaise: order.totalPaise,
    amountRefundedPaise: order.amountRefundedPaise ?? 0,
    status: order.status,
    eventTitles: order.lines.map((line: { eventTitle: string }) => line.eventTitle),
    paidAt: order.paidAt ?? order.createdAt,
    paymentMethodLabel: order.paymentMethodLabel ?? "Online payment",
  };
}
