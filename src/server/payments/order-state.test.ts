import { describe, expect, it } from "vitest";
import { afterCapturedPayment, afterFailedAttempt, afterRefund } from "./order-state";

describe("forward-only order payment states", () => {
  it("allows capture after a failed attempt or expired hold", () => {
    expect(afterCapturedPayment("failed")).toBe("paid");
    expect(afterCapturedPayment("expired")).toBe("paid");
    expect(afterCapturedPayment("cancelled")).toBe("paid");
  });

  it("ignores failed events after money was captured or refunded", () => {
    expect(afterFailedAttempt("paid")).toBe("paid");
    expect(afterFailedAttempt("partially_refunded")).toBe("partially_refunded");
    expect(afterFailedAttempt("refunded")).toBe("refunded");
    expect(afterCapturedPayment("refunded")).toBe("refunded");
  });

  it("tracks partial and full refund totals using integer paise", () => {
    expect(afterRefund(5000, 10000)).toBe("partially_refunded");
    expect(afterRefund(10000, 10000)).toBe("refunded");
    expect(() => afterRefund(1.5, 10000)).toThrow(RangeError);
    expect(() => afterRefund(10001, 10000)).toThrow(RangeError);
  });
});
