import { describe, expect, it } from "vitest";
import { profileSchema } from "./profile";

const minimal = { name: "A", collegeId: "0123456789abcdef01234567", terms: true, marketing: false };
describe("profile validation", () => {
  it("accepts only name and college with optional details omitted", () => {
    expect(profileSchema.safeParse(minimal).success).toBe(true);
  });
  it("normalises Indian mobile numbers and rejects invalid ones", () => {
    const valid = profileSchema.parse({ ...minimal, phone: "9876543210" });
    expect(valid.phone).toBe("+919876543210");
    expect(profileSchema.safeParse({ ...minimal, phone: "12345" }).success).toBe(false);
  });
  it("requires a complete emergency contact if any part is provided", () => {
    expect(profileSchema.safeParse({ ...minimal, emergencyName: "A" }).success).toBe(false);
  });
});
