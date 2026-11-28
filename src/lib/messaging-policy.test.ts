import { describe, expect, it } from "vitest";
import { isWithinCooldown, resolveCollegeAudience } from "./messaging-policy";

describe("messaging audience and nudge policy", () => {
  it("sends a college announcement to that college's attendees and POCs only", () => {
    expect(resolveCollegeAudience([
      { id: "attendee-a", collegeId: "a", roles: [] },
      { id: "poc-a", collegeId: "b", roles: [{ role: "college_poc", collegeId: "a" }] },
      { id: "attendee-b", collegeId: "b", roles: [] },
      { id: "deleted", collegeId: "a", roles: [], deleted: true },
    ], ["a"])).toEqual(["attendee-a", "poc-a"]);
  });

  it("deduplicates users who qualify through both college and POC grants", () => {
    expect(resolveCollegeAudience([
      { id: "same", collegeId: "a", roles: [{ role: "college_poc", collegeId: "a" }] },
    ], ["a"])).toEqual(["same"]);
  });

  it("enforces the six-hour nudge interval", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(isWithinCooldown(new Date(now.getTime() - 5 * 60 * 60_000), now)).toBe(true);
    expect(isWithinCooldown(new Date(now.getTime() - 7 * 60 * 60_000), now)).toBe(false);
    expect(isWithinCooldown(undefined, now)).toBe(false);
  });
});
