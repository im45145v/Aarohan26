import { describe, expect, it } from "vitest";
import {
  canTransition,
  checkEligibility,
  decisionSchema,
  type EligibilityEvent,
} from "./registration-rules";

const now = new Date("2026-03-02T00:00:00Z");
const event: EligibilityEvent = {
  category: "mixed",
  status: "open",
  regOpenAt: new Date("2026-03-01T00:00:00Z"),
  regCloseAt: new Date("2026-03-03T00:00:00Z"),
  capacity: 2,
  confirmedCount: 0,
  heldCount: 0,
  requiredProfileFields: [],
  eligibility: {},
};
const user = {
  name: "Player", collegeId: "college-a", programme: "MBA", phone: "9876543210", rollNumber: "A123",
};

describe("registration eligibility", () => {
  it.each([
    ["M", "male", true],
    ["M", "female", false],
    ["W", "female", true],
    ["W", "male", false],
    ["open", "other", true],
    ["men", "male", true],
    ["men", "female", false],
    ["men", "other", false],
    ["women", "female", true],
    ["women", "male", false],
    ["women", "prefer not to say", false],
    ["mixed", "other", true],
    ["mixed", "prefer not to say", true],
  ] as const)("checks %s category for %s", (category, gender, allowed) => {
    expect(checkEligibility({ ...user, gender }, { ...event, category }, now).ok).toBe(allowed);
  });
  it("requests only missing profile fields, including gender for gendered events", () => {
    expect(
      checkEligibility(
        { ...user, phone: undefined },
        { ...event, category: "women", requiredProfileFields: ["phone", "idDoc"] },
        now,
      ),
    ).toMatchObject({ ok: false, missing: ["gender", "phone", "idDoc"] });
  });
  it("requires valid participant details for open events", () => {
    expect(checkEligibility({ ...user, name: "A", gender: undefined, phone: "123", rollNumber: " " }, event, now))
      .toMatchObject({ ok: false, missing: ["name", "gender", "phone", "rollNumber"] });
    expect(checkEligibility({ ...user, gender: "other", phone: "+91 98765 43210" }, event, now).ok)
      .toBe(true);
  });
  it("does not ask for details when known eligibility already rules the user out", () => {
    expect(
      checkEligibility(
        { ...user, gender: "female" },
        { ...event, category: "men", requiredProfileFields: ["phone"] },
        now,
      ),
    ).toMatchObject({ ok: false, missing: [], reason: expect.stringContaining("men") });
  });
  it("rejects closed windows, held capacity, duplicates and ineligible colleges", () => {
    expect(checkEligibility(user, event, event.regCloseAt).ok).toBe(false);
    expect(checkEligibility(user, { ...event, confirmedCount: 1, heldCount: 1 }, now).ok).toBe(
      false,
    );
    expect(checkEligibility(user, event, now, true).ok).toBe(false);
    expect(
      checkEligibility(user, { ...event, eligibility: { colleges: ["college-b"] } }, now).ok,
    ).toBe(false);
  });
  it("requires a reason for rejection", () => {
    expect(decisionSchema.safeParse({ decision: "reject", note: " " }).success).toBe(false);
    expect(decisionSchema.safeParse({ decision: "approve" }).success).toBe(true);
  });
  it("allows only forward transitions and cancellation", () => {
    expect(canTransition("draft", "pending_college_approval")).toBe(true);
    expect(canTransition("pending_college_approval", "confirmed")).toBe(true);
    expect(canTransition("pending_payment", "confirmed")).toBe(false);
    expect(canTransition("confirmed", "draft")).toBe(false);
    expect(canTransition("confirmed", "cancelled")).toBe(true);
    expect(canTransition("cancelled", "draft")).toBe(false);
  });
});
