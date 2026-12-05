import { describe, expect, it } from "vitest";
import { demoVisibilityFilter, isPublicEvent } from "./demo-data";

describe("demo data visibility", () => {
  it("excludes demo records unless demo mode is enabled", () => {
    expect(demoVisibilityFilter(false)).toEqual({ isDemo: { $ne: true } });
    expect(demoVisibilityFilter(true)).toEqual({});
  });
  it("publishes only open or closed events and excludes demo events by default", () => {
    expect(isPublicEvent("open", false, false)).toBe(true);
    expect(isPublicEvent("closed", false, false)).toBe(true);
    expect(isPublicEvent("draft", false, true)).toBe(false);
    expect(isPublicEvent("archived", false, true)).toBe(false);
    expect(isPublicEvent("open", true, false)).toBe(false);
    expect(isPublicEvent("open", true, true)).toBe(true);
  });
});
