import { describe, expect, it } from "vitest";
import { demoParticipants } from "../../scripts/seed-demo-attendees";

describe("demo attendees", () => {
  it("uses unique, non-deliverable identity markers", () => {
    expect(demoParticipants).toHaveLength(24);
    expect(new Set(demoParticipants.map((item) => item.email))).toHaveLength(
      demoParticipants.length,
    );
    expect(
      demoParticipants.every(
        (item) => item.email.endsWith("@example.invalid") && item.name.startsWith("Demo "),
      ),
    ).toBe(true);
  });

  it("includes enough same-college participants for the seeded mixed rosters", () => {
    const ranchi = demoParticipants.filter((item) => item.collegeSlug === "iim-ranchi");
    const calcutta = demoParticipants.filter((item) => item.collegeSlug === "iim-calcutta");

    expect(ranchi).toHaveLength(11);
    expect(new Set(ranchi.map((item) => item.gender))).toEqual(new Set(["male"]));
    expect(calcutta).toHaveLength(3);
    expect(new Set(calcutta.map((item) => item.gender))).toEqual(new Set(["male", "female"]));
  });
});
