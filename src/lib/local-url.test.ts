import { describe, expect, it } from "vitest";
import { localNotificationUrl } from "./local-url";

describe("notification links", () => {
  const origin = "https://aarohan.example";

  it("preserves same-origin paths and queries", () => {
    expect(localNotificationUrl("/map?venue=court", origin).href)
      .toBe(`${origin}/map?venue=court`);
  });

  it.each(["//other.example/path", "/\\other.example/path", "https://other.example", undefined])(
    "falls back to the inbox for an unsafe link",
    (candidate) => {
      expect(localNotificationUrl(candidate, origin).href).toBe(`${origin}/inbox`);
    },
  );
});
