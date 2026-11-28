export function catalogNeedsUpdate(
  localVersion: string | null | undefined,
  remoteVersion: string,
): boolean {
  return !localVersion || localVersion !== remoteVersion;
}

export type LocalStarState = {
  targetType: "event" | "sport";
  targetId: string;
  following: boolean;
  updatedAt: number;
};

export function mergeLocalStars(
  local: LocalStarState[],
  remote: LocalStarState[],
): LocalStarState[] {
  const merged = new Map<string, LocalStarState>();
  for (const star of [...remote, ...local]) {
    const key = `${star.targetType}:${star.targetId}`;
    const current = merged.get(key);
    if (!current || star.updatedAt >= current.updatedAt) merged.set(key, star);
  }
  return [...merged.values()].filter((star) => star.following);
}
