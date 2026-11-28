import { describe, expect, it } from "vitest";
import { fixtureDay, matchesFixtureFilters } from "./fixture-filter";

describe("fixture filters", () => {
  const fixture = {
    eventId: "event", status: "scheduled", slot: { start: "2026-12-01T20:00:00Z", venueId: "court" },
    sides: [{ collegeId: "a", teamId: "team-a" }, { collegeId: "b", teamId: "team-b" }],
  };
  const filters = { eventId: "", day: "", sportId: "", venueId: "", mine: "" as const, collegeIds: ["a"], teamIds: ["team-a"] };
  const sports = { event: "sport" };

  it("uses the event timezone for the day filter", () => {
    expect(fixtureDay(fixture.slot.start)).toBe("2026-12-02");
    expect(matchesFixtureFilters(fixture, { ...filters, day: "2026-12-01" }, sports)).toBe(false);
    expect(matchesFixtureFilters(fixture, { ...filters, day: "2026-12-02" }, sports)).toBe(true);
  });

  it("combines venue, sport and own-entrant filters", () => {
    expect(matchesFixtureFilters(fixture, { ...filters, venueId: "court", sportId: "sport", mine: "college" }, sports)).toBe(true);
    expect(matchesFixtureFilters(fixture, { ...filters, mine: "college", collegeIds: ["c"] }, sports)).toBe(false);
    expect(matchesFixtureFilters(fixture, { ...filters, mine: "teams", teamIds: ["other"] }, sports)).toBe(false);
    expect(matchesFixtureFilters(fixture, { ...filters, mine: "teams", venueId: "other" }, sports)).toBe(false);
  });
});
