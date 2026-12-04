import { describe, expect, it } from "vitest";
import { getRetentionEligibleAt } from "./retention";

describe("retention eligibility", () => {
  it("counts from the calendar day after the fest in the fest timezone", () => {
    const endDate = new Date("2026-12-03T18:29:00.000Z");
    const eligibleAt = getRetentionEligibleAt(endDate, "Asia/Kolkata", 30);

    expect(eligibleAt.toISOString()).toBe("2027-01-02T18:30:00.000Z");
  });

  it("uses calendar-day arithmetic across daylight-saving changes", () => {
    const endDate = new Date("2026-03-08T16:00:00.000Z");
    const eligibleAt = getRetentionEligibleAt(endDate, "America/New_York", 0);

    expect(eligibleAt.toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });

  it("rejects invalid retention periods", () => {
    expect(() => getRetentionEligibleAt(new Date(), "Asia/Kolkata", -1)).toThrow();
    expect(() => getRetentionEligibleAt(new Date(), "Asia/Kolkata", 1.5)).toThrow();
  });
});
