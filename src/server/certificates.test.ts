import { describe, expect, it } from "vitest";
import { createCertificatePdf, createVerifyCode } from "./certificates";

describe("certificate generation", () => {
  it("creates opaque verification codes", () => {
    const first = createVerifyCode();
    const second = createVerifyCode();
    expect(first).toMatch(/^[A-Z0-9_-]{24,}$/);
    expect(second).not.toBe(first);
  });

  it("creates a branded PDF with the requested placement", async () => {
    const code = createVerifyCode();
    const bytes = await createCertificatePdf({
      name: "Test Player",
      eventTitle: "Football",
      kind: "winner",
      rank: 1,
      verifyCode: code,
    });
    const text = Buffer.from(bytes).subarray(0, 5).toString("ascii");
    expect(text).toBe("%PDF-");
  });
});
