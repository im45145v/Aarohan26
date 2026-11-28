export type OrderPaymentStatus =
  | "created"
  | "awaiting_payment"
  | "paid"
  | "failed"
  | "expired"
  | "cancelled"
  | "partially_refunded"
  | "refunded";

/** Payment events are monotonic: failed attempts never undo captured money. */
export function afterCapturedPayment(status: OrderPaymentStatus): OrderPaymentStatus {
  if (status === "paid" || status === "partially_refunded" || status === "refunded") return status;
  return "paid";
}

export function afterFailedAttempt(status: OrderPaymentStatus): OrderPaymentStatus {
  return status === "created" || status === "awaiting_payment" || status === "failed"
    ? "failed"
    : status;
}

export function afterRefund(
  amountRefundedPaise: number,
  orderTotalPaise: number,
): "partially_refunded" | "refunded" {
  if (
    !Number.isSafeInteger(amountRefundedPaise) ||
    !Number.isSafeInteger(orderTotalPaise) ||
    amountRefundedPaise < 0 ||
    orderTotalPaise < 1 ||
    amountRefundedPaise > orderTotalPaise
  )
    throw new RangeError("Refund totals must be valid integer paise.");
  return amountRefundedPaise === orderTotalPaise ? "refunded" : "partially_refunded";
}
