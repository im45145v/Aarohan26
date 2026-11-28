export type MedalPlacing = { rank: number; collegeId: string };

export function collegeMedals(
  results: { eventId: string; placings: MedalPlacing[] }[],
  collegeId: string,
) {
  return results.flatMap((result) =>
    result.placings
      .filter((placing) => placing.collegeId === collegeId && [1, 2, 3].includes(placing.rank))
      .map((placing) => ({ eventId: result.eventId, rank: placing.rank })),
  );
}

export function medalTally(
  results: { placings: MedalPlacing[] }[],
  points = { gold: 3, silver: 2, bronze: 1 },
) {
  const tally = new Map<string, { collegeId: string; gold: number; silver: number; bronze: number; points: number }>();
  for (const result of results) {
    for (const placing of result.placings) {
      if (![1, 2, 3].includes(placing.rank)) continue;
      const row = tally.get(placing.collegeId) ?? {
        collegeId: placing.collegeId,
        gold: 0,
        silver: 0,
        bronze: 0,
        points: 0,
      };
      if (placing.rank === 1) row.gold++;
      if (placing.rank === 2) row.silver++;
      if (placing.rank === 3) row.bronze++;
      row.points += placing.rank === 1 ? points.gold : placing.rank === 2 ? points.silver : points.bronze;
      tally.set(placing.collegeId, row);
    }
  }
  return [...tally.values()].sort(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.collegeId.localeCompare(b.collegeId),
  );
}
