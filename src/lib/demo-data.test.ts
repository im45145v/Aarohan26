import { describe, expect, it } from "vitest";
import { demoVisibilityFilter } from "./demo-data";

describe("demo data visibility", () => {
  it("excludes demo records unless demo mode is enabled", () => {
    expect(demoVisibilityFilter(false)).toEqual({ isDemo: { $ne: true } });
    expect(demoVisibilityFilter(true)).toEqual({});
  });
});
