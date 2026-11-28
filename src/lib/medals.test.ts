import { describe, expect, it } from "vitest";
import { collegeMedals, medalTally } from "./medals";

describe("medalTally", () => {
  it("ranks by gold, then silver, then bronze", () => {
    const tally = medalTally([
      { placings: [{ rank: 1, collegeId: "A" }, { rank: 2, collegeId: "B" }] },
      { placings: [{ rank: 1, collegeId: "B" }, { rank: 3, collegeId: "A" }] },
    ]);
    expect(tally[0].collegeId).toBe("B");
  });

  describe("collegeMedals", () => {
    it("shows each medal awarded to the requested college, including shared bronze", () => {
      expect(collegeMedals([
        { eventId: "one", placings: [{ rank: 1, collegeId: "A" }, { rank: 2, collegeId: "B" }] },
        { eventId: "two", placings: [{ rank: 3, collegeId: "A" }, { rank: 3, collegeId: "A" }] },
      ], "A")).toEqual([
        { eventId: "one", rank: 1 },
        { eventId: "two", rank: 3 },
        { eventId: "two", rank: 3 },
      ]);
    });
  });
  it("uses configured medal points", () => {
    expect(medalTally([{ placings: [{ rank: 1, collegeId: "A" }] }], { gold: 5, silver: 3, bronze: 1 })[0].points).toBe(5);
  });
});
