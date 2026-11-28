import { describe, expect, it } from "vitest";
import { medalTally } from "./medals";

describe("medalTally", () => {
  it("ranks by gold, then silver, then bronze", () => {
    const tally = medalTally([
      { placings: [{ rank: 1, collegeId: "A" }, { rank: 2, collegeId: "B" }] },
      { placings: [{ rank: 1, collegeId: "B" }, { rank: 3, collegeId: "A" }] },
    ]);
    expect(tally[0].collegeId).toBe("B");
  });
  it("uses configured medal points", () => {
    expect(medalTally([{ placings: [{ rank: 1, collegeId: "A" }] }], { gold: 5, silver: 3, bronze: 1 })[0].points).toBe(5);
  });
});
