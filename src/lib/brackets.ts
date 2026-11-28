export type BracketSeed = { id: string; label: string; collegeId: string };

export function singleEliminationRounds(seedCount: number): number {
  return seedCount <= 1 ? 1 : Math.ceil(Math.log2(seedCount));
}

export function singleEliminationBracket(seeds: BracketSeed[]) {
  if (seeds.length < 2) return [];
  const size = 2 ** Math.ceil(Math.log2(seeds.length));
  const padded = [...seeds];
  while (padded.length < size) padded.push({ id: `bye-${padded.length}`, label: "BYE", collegeId: "" });

  const rounds: { round: number; matches: { matchNo: number; sides: BracketSeed[] }[] }[] = [];
  const firstRound = [];
  for (let i = 0; i < size; i += 2) {
    firstRound.push({
      matchNo: i / 2 + 1,
      sides: [padded[i], padded[i + 1]],
    });
  }
  rounds.push({ round: 1, matches: firstRound });

  let matchCount = size / 4;
  for (let round = 2; matchCount >= 1; round++, matchCount /= 2) {
    rounds.push({
      round,
      matchNo: 0,
      matches: Array.from({ length: matchCount }, (_, i) => ({ matchNo: i + 1, sides: [] })),
    } as never);
  }
  return rounds;
}

export function roundRobin(seeds: BracketSeed[]) {
  const matches: { sides: [BracketSeed, BracketSeed] }[] = [];
  for (let i = 0; i < seeds.length; i++) {
    for (let j = i + 1; j < seeds.length; j++) matches.push({ sides: [seeds[i], seeds[j]] });
  }
  return matches;
}
