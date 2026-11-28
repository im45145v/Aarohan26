import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("writes a BOM, RFC-style quoted cells and CRLF rows", () => {
    expect(toCsv([["name", "note"], ['A, "B"', "first\r\nsecond"]])).toBe(
      '\uFEFFname,note\r\n"A, ""B""","first\r\nsecond"',
    );
  });

  it("neutralizes formula prefixes, including tab and carriage return", () => {
    expect(toCsv([["=1", "+1", "-1", "@x", "\t=1", "\r=1", "safe"]])).toBe(
      '\uFEFF\'=1,\'+1,\'-1,\'@x,\'\t=1,"\'\r=1",safe',
    );
  });

  it("handles empty and non-string cells", () => {
    expect(toCsv([[null, undefined, 0, false]])).toBe("\uFEFF,,0,false");
  });
});
