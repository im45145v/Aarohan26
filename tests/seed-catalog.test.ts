import { describe, expect, it } from "vitest";
import { catalogEventSlug, demoCatalogUpsertFilter } from "../scripts/seed-catalog";

describe("demo catalog seeding", () => {
  it("uses isolated slugs without changing real catalog slugs", () => {
    expect(catalogEventSlug("Cricket Men", false)).toBe("cricket-men");
    expect(catalogEventSlug("Cricket Men", true)).toBe("demo-catalog-cricket-men");
  });

  it("rejects existing non-demo events at demo slugs", () => {
    expect(() => demoCatalogUpsertFilter("demo-catalog-cricket-men", false)).toThrow(
      "the slug belongs to a non-demo event",
    );
    expect(() => demoCatalogUpsertFilter("demo-catalog-cricket-men", undefined)).toThrow(
      "the slug belongs to a non-demo event",
    );
  });

  it("only upserts an unused or already-demo slug as a demo event", () => {
    expect(demoCatalogUpsertFilter("demo-catalog-cricket-men", null)).toEqual({
      slug: "demo-catalog-cricket-men",
      isDemo: true,
    });
    expect(demoCatalogUpsertFilter("demo-catalog-cricket-men", true)).toEqual({
      slug: "demo-catalog-cricket-men",
      isDemo: true,
    });
  });
});
