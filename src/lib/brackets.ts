export type BracketSeed = { id: string; label: string; collegeId: string };
export type BracketMatch = {
  matchNo: number;
  sides: [BracketSeed | null, BracketSeed | null];
};
export type BracketRound = { round: number; matches: BracketMatch[] };

export function nextMatchPosition(matchNo: number): { matchNo: number; side: 0 | 1 } {
  if (!Number.isSafeInteger(matchNo) || matchNo < 1) {
    throw new Error("Match number must be a positive integer.");
  }
  return { matchNo: Math.ceil(matchNo / 2), side: matchNo % 2 === 1 ? 0 : 1 };
}

export function singleEliminationRounds(seedCount: number): number {
  if (!Number.isSafeInteger(seedCount) || seedCount < 2) {
    throw new Error("At least two entrants are required.");
  }
  return Math.ceil(Math.log2(seedCount));
}

/**
 * Seed positions are mirrored each round: 1 v 8, 4 v 5, 2 v 7, 3 v 6.
 * A null first-round side is a bye, not an entrant or a completed fixture.
 */
export function singleEliminationBracket(seeds: BracketSeed[]): BracketRound[] {
  const rounds = singleEliminationRounds(seeds.length);
  if (new Set(seeds.map((seed) => seed.id)).size !== seeds.length) {
    throw new Error("Entrants must be unique.");
  }
  let positions = [1, 2];
  for (let size = 4; size <= 2 ** rounds; size *= 2) {
    positions = positions.flatMap((position) => [position, size + 1 - position]);
  }
  const first: BracketMatch[] = [];
  for (let i = 0; i < positions.length; i += 2) {
    first.push({
      matchNo: i / 2 + 1,
      sides: [seeds[positions[i] - 1] ?? null, seeds[positions[i + 1] - 1] ?? null],
    });
  }
  return Array.from({ length: rounds }, (_, index) => ({
    round: index + 1,
    matches: index === 0
      ? first
      : Array.from({ length: first.length / 2 ** index }, (_, match) => ({
          matchNo: match + 1,
          sides: [null, null] as [null, null],
        })),
  }));
}

export function roundRobin(seeds: BracketSeed[]) {
  if (seeds.length < 2 || new Set(seeds.map((seed) => seed.id)).size !== seeds.length) {
    throw new Error("At least two unique entrants are required.");
  }
  const matches: { sides: [BracketSeed, BracketSeed] }[] = [];
  for (let i = 0; i < seeds.length; i++) {
    for (let j = i + 1; j < seeds.length; j++) matches.push({ sides: [seeds[i], seeds[j]] });
  }
  return matches;
}
