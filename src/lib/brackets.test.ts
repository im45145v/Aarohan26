import { describe, expect, it } from "vitest";
import { nextMatchPosition, roundRobin, singleEliminationBracket } from "./brackets";

const seeds = (count: number) => Array.from({ length: count }, (_, index) => ({
  id: String(index + 1), label: `Team ${index + 1}`, collegeId: String(index + 1),
}));

describe("bracket generation", () => {
  it("awards six-team byes to the top seeds without a bye-vs-bye match", () => {
    const bracket = singleEliminationBracket(seeds(6));
    expect(bracket.map((round) => round.matches.length)).toEqual([4, 2, 1]);
    expect(bracket[0].matches.map((match) => match.sides.map((side) => side?.id ?? null)))
      .toEqual([["1", null], ["4", "5"], ["2", null], ["3", "6"]]);
  });

  it("places each of eight seeds exactly once with no byes", () => {
    const matches = singleEliminationBracket(seeds(8))[0].matches;
    expect(matches.flatMap((match) => match.sides.map((side) => side?.id)))
      .toEqual(["1", "8", "4", "5", "2", "7", "3", "6"]);
  });

  it("generates every round-robin pairing once", () => {
    const matches = roundRobin(seeds(4));
    expect(matches.map((match) => match.sides.map((side) => side.id).join("-")))
      .toEqual(["1-2", "1-3", "1-4", "2-3", "2-4", "3-4"]);
  });

  it("places winners of adjacent matches into opposite sides of the same next match", () => {
    expect([1, 2, 3, 4].map(nextMatchPosition)).toEqual([
      { matchNo: 1, side: 0 }, { matchNo: 1, side: 1 },
      { matchNo: 2, side: 0 }, { matchNo: 2, side: 1 },
    ]);
    expect(() => nextMatchPosition(0)).toThrow();
  });

  it("rejects duplicate or insufficient entrants", () => {
    expect(() => singleEliminationBracket(seeds(1))).toThrow();
    expect(() => roundRobin([seeds(2)[0], seeds(2)[0]])).toThrow();
  });
});
