import { describe, expect, it } from "vitest";
import { fixtureTimeInput, fixtureTimeWithOffset } from "./fixture-time";

describe("fixture schedule time", () => {
  it("displays UTC instants in India time independently of the browser timezone", () => {
    expect(fixtureTimeInput("2026-12-01T20:45:12.123Z")).toBe("2026-12-02T02:15:12.123");
    expect(fixtureTimeInput("")).toBe("");
  });

  it("submits India time with an explicit offset, including seconds", () => {
    expect(new Date(fixtureTimeWithOffset("2026-12-02T02:15:12")).toISOString())
      .toBe("2026-12-01T20:45:12.000Z");
    expect(new Date(fixtureTimeWithOffset("2026-12-02T02:15:12.123")).toISOString())
      .toBe("2026-12-01T20:45:12.123Z");
    expect(fixtureTimeWithOffset("2026-12-02T02:15")).toBe("2026-12-02T02:15:00+05:30");
  });
});
