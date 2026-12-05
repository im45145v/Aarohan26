import { describe, expect, it } from "vitest";
import { findObsoleteNonDemoEvents } from "../scripts/cleanup-catalog";

describe("catalog cleanup selection", () => {
  it("ignores official categories and demo events, including demo slugs", () => {
    const records = [
      { _id: "official", slug: "cricket-m", title: "Cricket (M)", status: "open" },
      {
        _id: "demo",
        slug: "demo-catalog-event-01",
        title: "Demo Event 01",
        status: "open",
        isDemo: true,
      },
      { _id: "legacy", slug: "cricket-men", title: "Cricket Men", status: "open" },
      { _id: "other", slug: "local-test", title: "Local Test", status: "closed" },
    ];

    expect(findObsoleteNonDemoEvents(records)).toEqual([records[2], records[3]]);
  });
});
