import { describe, expect, it, vi } from "vitest";

vi.mock("@/models/User", () => ({
  User: {
    findOne: vi.fn(() => ({
      select: () => ({ lean: async () => ({ idDocKey: "uploads/owner/document" }) }),
    })),
  },
}));
vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({ APP_AWS_REGION: "ap-south-1", S3_BUCKET_UPLOADS: "test" }),
}));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: vi.fn(async () => "signed-url") }));
import { getIdDocumentUrl, matchesFileSignature, uploadSchema } from "./uploads";

describe("private ID documents", () => {
  it("accepts only JPEG, PNG or PDF up to 5 MB", () => {
    expect(uploadSchema.safeParse({ type: "image/png", size: 5 * 1024 * 1024 }).success).toBe(true);
    expect(uploadSchema.safeParse({ type: "image/png", size: 6 * 1024 * 1024 }).success).toBe(
      false,
    );
    expect(uploadSchema.safeParse({ type: "application/x-msdownload", size: 12 }).success).toBe(
      false,
    );
  });
  it("checks file signatures instead of trusting a supplied MIME type", () => {
    expect(matchesFileSignature("application/pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(
      true,
    );
    expect(matchesFileSignature("image/png", new TextEncoder().encode("MZ fake executable"))).toBe(
      false,
    );
  });
  it("allows only the owner and admins to request a signed GET", async () => {
    const ownerId = "0123456789abcdef01234567";
    await expect(getIdDocumentUrl({ id: ownerId, roles: [] }, ownerId)).resolves.toBe("signed-url");
    await expect(
      getIdDocumentUrl({ id: "abcdefabcdefabcdefabcdef", roles: [{ role: "admin" }] }, ownerId),
    ).resolves.toBe("signed-url");
    await expect(
      getIdDocumentUrl(
        { id: "abcdefabcdefabcdefabcdef", roles: [{ role: "college_poc", collegeId: "a" }] },
        ownerId,
      ),
    ).rejects.toThrow("Not permitted");
  });
});
