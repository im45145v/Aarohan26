import { describe, expect, it } from "vitest";
import eventDetails from "../skills/event-context/references/event.json";
import { colleges } from "../scripts/seed-base";
import {
  catalogEntries,
  catalogEventSlug,
  demoCatalogEntries,
  demoCatalogUpsertFilter,
} from "../scripts/seed-catalog";

describe("demo catalog seeding", () => {
  it("seeds only the participating colleges from the event context", () => {
    expect(colleges.map((college) => college.shortName)).toEqual(eventDetails.colleges);
    expect(new Set(colleges.map((college) => college.slug)).size).toBe(colleges.length);
  });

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

  it("matches the official 15-category catalog and leaves team configuration TBA", () => {
    expect(catalogEntries).toHaveLength(15);
    expect(catalogEntries.every((entry) => entry.feePaise === 79900)).toBe(true);
    expect(catalogEntries.every((entry) => !("teamMin" in entry) && !("teamMax" in entry))).toBe(
      true,
    );
    expect(catalogEntries.map(({ slug }) => slug)).toContain("athletics-mw");
    expect(catalogEntries.find(({ slug }) => slug === "athletics-mw")).toMatchObject({
      title: "Athletics (M+W)",
      category: "open",
      format: "track-field",
    });
    expect(catalogEntries.find(({ slug }) => slug === "badminton-m")).toMatchObject({
      title: "Badminton (M)",
      category: "M",
      format: "individual-draw",
    });
  });

  it("uses obviously fake names for demo-only events", () => {
    expect(demoCatalogEntries.map(({ title }) => title)).toEqual([
      "Demo Event Alpha",
      "Demo Event Beta",
      "Demo Event Gamma",
      "Demo Event Delta",
      "Demo Event Epsilon",
    ]);
  });
});
