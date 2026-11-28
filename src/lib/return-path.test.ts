import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./return-path";

describe("sign-in return path", () => {
  it("accepts only local event and invitation paths", () => {
    expect(safeReturnPath("/events/basketball-3x3-mixed")).toBe("/events/basketball-3x3-mixed");
    expect(safeReturnPath("/join/ABCD2345")).toBe("/join/ABCD2345");
    expect(safeReturnPath("//example.com")).toBeUndefined();
    expect(safeReturnPath("/events/foo?next=https://example.com")).toBeUndefined();
    expect(safeReturnPath("/join/../me")).toBeUndefined();
  });
});
