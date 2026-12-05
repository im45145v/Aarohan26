import { describe, expect, it } from "vitest";
import { calculatePrice, calculateTax } from "./pricing";

describe("calculatePrice", () => {
  it("prices solo and free entries in paise", () => {
    expect(calculatePrice({ participation: "solo", feePaise: 30000 })).toBe(30000);
    expect(calculatePrice({ participation: "solo", feePaise: 0 })).toBe(0);
  });

  it("prices a captain's team payment by the event fee unit", () => {
    const team = {
      participation: "team",
      feePaise: 30000,
      teamPayment: "captain",
      memberCount: 3,
    };
    expect(calculatePrice({ ...team, feeUnit: "per_team" })).toBe(30000);
    expect(calculatePrice({ ...team, feeUnit: "per_person" })).toBe(90000);
    expect(calculatePrice({ ...team, feePaise: 0, feeUnit: "per_person" })).toBe(0);
  });

  it("uses the stored per-member share for split teams", () => {
    const team = { participation: "team", teamPayment: "split" };
    expect(calculatePrice({ ...team, feeUnit: "per_team", sharePaise: 10001 })).toBe(10001);
    expect(calculatePrice({ ...team, feeUnit: "per_person", sharePaise: 30000 })).toBe(30000);
    expect(calculatePrice({ ...team, feeUnit: "per_team", sharePaise: 0 })).toBe(0);
  });

  it("rejects fractional, negative, missing and overflowing values", () => {
    expect(() => calculatePrice({ participation: "solo", feePaise: 0.5 })).toThrow();
    expect(() =>
      calculatePrice({
        participation: "team",
        teamPayment: "split",
        feeUnit: "per_team",
        sharePaise: -1,
      }),
    ).toThrow();
    expect(() => calculatePrice({ participation: "team", teamPayment: "split" })).toThrow();
    expect(() =>
      calculatePrice({
        participation: "team",
        feePaise: Number.MAX_SAFE_INTEGER,
        feeUnit: "per_person",
        teamPayment: "captain",
        memberCount: 2,
      }),
    ).toThrow();
  });
});

describe("calculateTax", () => {
  it("calculates GST in integer paise from the configured basis-point rate", () => {
    expect(calculateTax(79900, 1800)).toBe(14382);
    expect(calculateTax(101, 500)).toBe(5);
  });
  it("rejects an unconfirmed or invalid GST rate", () => {
    expect(() => calculateTax(79900, 0)).toThrow();
    expect(() => calculateTax(79900, 10001)).toThrow();
    expect(() => calculateTax(0.5, 1800)).toThrow();
  });
});
