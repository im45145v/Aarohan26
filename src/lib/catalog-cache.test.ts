import { describe, expect, it } from "vitest";
import { catalogNeedsUpdate, mergeLocalStars } from "./catalog-cache";

describe("catalog cache", () => {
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
