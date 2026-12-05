import { describe, expect, it } from "vitest";
import { canTransitionFixtureStatus } from "./fixture-status";

describe("fixture status transitions", () => {
  it("allows start, finish, postponement, rescheduling, and cancellation", () => {
    expect(canTransitionFixtureStatus("scheduled", "live")).toBe(true);
    expect(canTransitionFixtureStatus("live", "completed")).toBe(true);
    expect(canTransitionFixtureStatus("scheduled", "postponed")).toBe(true);
    expect(canTransitionFixtureStatus("postponed", "scheduled")).toBe(true);
    expect(canTransitionFixtureStatus("live", "cancelled")).toBe(true);
    expect(canTransitionFixtureStatus("cancelled", "cancelled")).toBe(true);
  });
  it("rejects backward transitions and terminal fixture edits", () => {
    expect(canTransitionFixtureStatus("live", "scheduled")).toBe(false);
    expect(canTransitionFixtureStatus("postponed", "live")).toBe(false);
    expect(canTransitionFixtureStatus("completed", "live")).toBe(false);
    expect(canTransitionFixtureStatus("cancelled", "scheduled")).toBe(false);
  });
});