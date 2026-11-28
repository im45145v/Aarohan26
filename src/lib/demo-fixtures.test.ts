import { describe, expect, it } from "vitest";
import { assertDemoTarget, demoBracket } from "../../scripts/seed-demo-fixtures";

const fest = { startDate: "2026-12-01", endDate: "2026-12-03", timeZone: "Asia/Kolkata" };
const seeds = Array.from({ length: 6 }, (_, index) => ({
  id: `team-${index + 1}`,
  label: `Demo team ${index + 1}`,
  collegeId: `college-${index + 1}`,
}));

describe("demo fixture bracket", () => {
  it("schedules six teams and advances byes into the correct semifinals", () => {
    const fixtures = demoBracket(seeds, "event", "venue", fest);
    expect(fixtures).toHaveLength(7);
    const first = fixtures.filter((fixture) => fixture.round === 1);
    const semis = fixtures.filter((fixture) => fixture.round === 2);
    const final = fixtures.find((fixture) => fixture.round === 3)!;
    expect(first.map((fixture) => fixture.sides.map((side) => side.label))).toEqual([
      ["Demo team 1", "TBD"],
      ["Demo team 4", "Demo team 5"],
      ["Demo team 2", "TBD"],
      ["Demo team 3", "Demo team 6"],
    ]);
    expect(semis.map((fixture) => fixture.sides.map((side) => side.label))).toEqual([
      ["Demo team 1", "TBD"],
      ["Demo team 2", "TBD"],
    ]);
    expect(first.map((fixture) => String(fixture.nextFixtureId))).toEqual([
      String(semis[0]._id),
      String(semis[0]._id),
      String(semis[1]._id),
      String(semis[1]._id),
    ]);
    expect(semis.map((fixture) => String(fixture.nextFixtureId))).toEqual([
      String(final._id),
      String(final._id),
    ]);
    expect(first.map((fixture) => fixture.status)).toEqual([
      "completed",
      "scheduled",
      "completed",
      "scheduled",
    ]);
    expect(first[1].slot?.start.toISOString()).toBe("2026-12-01T05:30:00.000Z");
    expect(semis[0].slot?.start.toISOString()).toBe("2026-12-02T03:30:00.000Z");
    expect(final.slot?.start.toISOString()).toBe("2026-12-03T03:30:00.000Z");
  });

  it("rejects an incomplete fest or the wrong number of teams", () => {
    expect(() =>
      demoBracket(seeds, "event", "venue", { ...fest, endDate: "2026-12-02" }),
    ).toThrow();
    expect(() => demoBracket(seeds.slice(0, 5), "event", "venue", fest)).toThrow();
  });

  it("only allows a local non-production demo database", () => {
    expect(() =>
      assertDemoTarget("mongodb://127.0.0.1:27017", "aarohan_demo", "development"),
    ).not.toThrow();
    expect(() => assertDemoTarget("mongodb://127.0.0.1:27017", "aarohan", "development")).toThrow();
    expect(() =>
      assertDemoTarget("mongodb://example.com:27017", "aarohan_demo", "development"),
    ).toThrow();
    expect(() =>
      assertDemoTarget("mongodb://localhost:27017", "aarohan_demo", "production"),
    ).toThrow();
    expect(() =>
      assertDemoTarget("mongodb+srv://example.com", "aarohan_demo", "development"),
    ).toThrow();
  });
});
