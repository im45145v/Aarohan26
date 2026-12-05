import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { catalogEntries } from "../scripts/seed-catalog";
import { catalogMigrationPlan } from "../scripts/migrate-catalog";

const sportId = new mongoose.Types.ObjectId();
const event = {
  _id: new mongoose.Types.ObjectId(),
  slug: "cricket-m",
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  sportId,
  title: "Cricket Men",
  category: "M",
  participation: "team",
  format: "team-roster",
  feePaise: 10000,
  feeUnit: "per_team",
  status: "open",
  confirmedCount: 0,
  heldCount: 0,
  teamMin: 8,
  teamMax: 11,
  capacity: 20,
  regOpenAt: new Date("2026-01-01T00:00:00Z"),
  regCloseAt: new Date("2026-02-01T00:00:00Z"),
  slots: [{ start: new Date("2026-12-25T00:00:00Z") }],
};

describe("catalog migration plan", () => {
  it("proposes locked fee and TBA rules without applying changes", () => {
    const plan = catalogMigrationPlan(event, catalogEntries.find((entry) => entry.slug === event.slug)!, sportId, 0);
    expect(plan).toMatchObject({
      changed: true,
      needsManualReview: false,
      set: { feePaise: 79900, feeUnit: "per_person", status: "draft" },
      unset: ["teamMin", "teamMax", "capacity", "regOpenAt", "regCloseAt", "slots"],
    });
  });
  it("flags registrations, confirmed entries, or holds for manual review", () => {
    const entry = catalogEntries.find((item) => item.slug === event.slug)!;
    expect(catalogMigrationPlan(event, entry, sportId, 1).needsManualReview).toBe(true);
    expect(catalogMigrationPlan({ ...event, confirmedCount: 1 }, entry, sportId, 0).needsManualReview).toBe(true);
    expect(catalogMigrationPlan({ ...event, heldCount: 1 }, entry, sportId, 0).needsManualReview).toBe(true);
  });
});