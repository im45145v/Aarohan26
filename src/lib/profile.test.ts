import { describe, expect, it } from "vitest";
import { profileSchema } from "./profile";

const minimal = { name: "Alex", collegeId: "0123456789abcdef01234567", terms: true, marketing: false };
describe("profile validation", () => {
  it("accepts only name and college with optional details omitted", () => {
    expect(profileSchema.safeParse(minimal).success).toBe(true);
  });
  it("normalises Indian mobile numbers and rejects invalid ones", () => {
    const valid = profileSchema.parse({ ...minimal, phone: "9876543210" });
    expect(valid.phone).toBe("+919876543210");
    expect(profileSchema.parse({ ...minimal, phone: "+91 987 654 3210" }).phone).toBe("+919876543210");
    expect(profileSchema.safeParse({ ...minimal, phone: "12345" }).success).toBe(false);
  });
  it("enforces the name and roll-number bounds without imposing a roll format", () => {
    expect(profileSchema.safeParse({ ...minimal, name: "A" }).success).toBe(false);
    expect(profileSchema.safeParse({ ...minimal, name: "A".repeat(81) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...minimal, rollNumber: "X-7/PGP" }).success).toBe(true);
    expect(profileSchema.safeParse({ ...minimal, rollNumber: "A".repeat(31) }).success).toBe(false);
  });
  it("requires a complete emergency contact if any part is provided", () => {
    expect(profileSchema.safeParse({ ...minimal, emergencyName: "A" }).success).toBe(false);
  });
});
