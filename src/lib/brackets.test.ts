import { describe, expect, it } from "vitest";
import { roundRobin, singleEliminationBracket, singleEliminationRounds } from "./brackets";

describe("brackets", () => {
  it("creates byes for six seeds", () => {
    const seeds = Array.from({ length: 6 }, (_, i) => ({
      id: String(i), label: `Team ${i}`, collegeId: String(i),
    }));
    const bracket = singleEliminationBracket(seeds);
    expect(bracket[0].matches).toHaveLength(4);
    expect(bracket[0].matches.flatMap((match) => match.sides).filter((seed) => seed.label === "BYE")).toHaveLength(2);
  });
  it("creates a round-robin for four teams", () => {
    expect(roundRobin(Array.from({ length: 4 }, (_, i) => ({ id: String(i), label: "", collegeId: "" })))).toHaveLength(6);
  });
  it("calculates round counts", () => {
    expect(singleEliminationRounds(6)).toBe(3);
  });
});
