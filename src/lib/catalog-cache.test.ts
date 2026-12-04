import { describe, expect, it } from "vitest";
import {
  catalogCacheVersion,
  catalogNeedsUpdate,
  isCurrentCatalogCacheVersion,
  mergeLocalStars,
} from "./catalog-cache";

describe("catalog cache", () => {
  it("invalidates pre-schema-version catalog caches", () => {
    expect(isCurrentCatalogCacheVersion("a1b2c3d4")).toBe(false);
    expect(isCurrentCatalogCacheVersion(undefined)).toBe(false);
    expect(isCurrentCatalogCacheVersion("catalog-v2:")).toBe(false);
  });

  it("accepts caches written with the current schema", () => {
    const version = catalogCacheVersion("a1b2c3d4e5f6a7b8");
    expect(version).toBe("catalog-v2:a1b2c3d4e5f6a7b8");
    expect(isCurrentCatalogCacheVersion(version)).toBe(true);
  });

  it("forces an upgrade when the server data hash is unchanged", () => {
    const serverVersion = "a1b2c3d4e5f6a7b8";
    expect(catalogNeedsUpdate(serverVersion, catalogCacheVersion(serverVersion))).toBe(true);
    expect(
      catalogNeedsUpdate(catalogCacheVersion(serverVersion), catalogCacheVersion(serverVersion)),
    ).toBe(false);
  });

  it("downloads only when the version changes", () => {
    expect(catalogNeedsUpdate(null, "abc")).toBe(true);
    expect(catalogNeedsUpdate("abc", "abc")).toBe(false);
    expect(catalogNeedsUpdate("old", "new")).toBe(true);
  });

  it("merges stars with the latest local or server state", () => {
    const merged = mergeLocalStars(
      [{ targetType: "event", targetId: "a", following: true, updatedAt: 20 }],
      [{ targetType: "event", targetId: "a", following: false, updatedAt: 10 }],
    );
    expect(merged).toEqual([
      { targetType: "event", targetId: "a", following: true, updatedAt: 20 },
    ]);
  });
});
