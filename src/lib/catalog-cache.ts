const CATALOG_CACHE_SCHEMA = "catalog-v2";

export function catalogCacheVersion(serverVersion: string): string {
  return `${CATALOG_CACHE_SCHEMA}:${serverVersion}`;
}

export function isCurrentCatalogCacheVersion(version: string | undefined): boolean {
  return new RegExp(`^${CATALOG_CACHE_SCHEMA}:[a-f\\d]{16}$`, "i").test(version ?? "");
}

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
