import { describe, expect, it } from "vitest";
import { findClashes, liveAndNext } from "./schedule";
import type { CatalogEvent } from "@/server/events";

const event = (id: string, start: string, end: string): CatalogEvent =>
  ({
    id,
    slug: id,
    title: id,
    sport: { id: "sport", name: "Sport", slug: "sport", colorKey: "cat-1" },
    category: "mixed",
    participation: "solo",
    feeLabel: "Free",
    capacity: 10,
    remaining: 10,
    registrationState: "open",
    regOpenAt: start,
    regCloseAt: end,
    collegeApproval: false,
    eligibility: { colleges: [], programmes: [] },
    slots: [{ start, end, venue: { id: "venue", name: "Venue", slug: "venue", kind: "ground" } }],
    rules: "",
    featured: false,
  }) as CatalogEvent;

describe("schedule", () => {
  it("splits live and next-two-hour events using the app clock", () => {
    const now = new Date("2026-12-01T10:30:00Z");
    const result = liveAndNext(
      [
        event("live", "2026-12-01T10:00:00Z", "2026-12-01T11:00:00Z"),
        event("next", "2026-12-01T12:00:00Z", "2026-12-01T13:00:00Z"),
        event("later", "2026-12-01T15:00:00Z", "2026-12-01T16:00:00Z"),
      ],
      now,
    );
    expect(result.live.map((item) => item.id)).toEqual(["live"]);
    expect(result.next.map((item) => item.id)).toEqual(["next"]);
  });

  it("warns for overlapping registrations", () => {
    expect(
      findClashes([
        { slots: [{ start: "2026-12-01T10:00:00Z", end: "2026-12-01T11:00:00Z" }] },
        { slots: [{ start: "2026-12-01T10:30:00Z", end: "2026-12-01T12:00:00Z" }] },
      ]),
    ).toEqual([{ a: 0, b: 1 }]);
  });
});
