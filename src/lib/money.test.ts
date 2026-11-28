import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
describe("formatMoney", () => {
  it("formats integer paise without rounding", () => {
    expect(formatMoney(30000)).toBe("₹300");
    expect(formatMoney(1234567)).toBe("₹12,345.67");
    expect(formatMoney(1)).toBe("₹0.01");
  });
  it("rejects fractional and invalid amounts", () => {
    expect(() => formatMoney(1.5)).toThrow();
    expect(() => formatMoney(-1)).toThrow();
  });
});
