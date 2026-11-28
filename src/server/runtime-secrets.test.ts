import { describe, expect, it, vi } from "vitest";
import { loadRuntimeSecrets } from "./runtime-secrets";

describe("runtime secrets", () => {
  it("loads only approved keys and removes stale optional values", async () => {
    const env: Record<string, string | undefined> = { CRON_SECRET: "stale", FEST_NAME: "Fest" };
    const getSecret = vi.fn(async () => JSON.stringify({
      MONGODB_URI: "mongodb://localhost/test", MONGODB_DB: "test", AUTH_SECRET: "x".repeat(32),
      ABLY_API_KEY: "test-key",
    }));
    await loadRuntimeSecrets("secret-arn", env, getSecret);
    expect(getSecret).toHaveBeenCalledWith("secret-arn");
    expect(env.MONGODB_DB).toBe("test");
    expect(env.ABLY_API_KEY).toBe("test-key");
    expect(env.CRON_SECRET).toBeUndefined();
    expect(env.FEST_NAME).toBe("Fest");
  });

  it("fails closed without logging or installing malformed secrets", async () => {
    const env = { AUTH_SECRET: "previous" };
    await expect(loadRuntimeSecrets("arn", env, async () => JSON.stringify({
      MONGODB_URI: "mongodb://localhost/test", MONGODB_DB: "test", AUTH_SECRET: "x".repeat(32),
      UNEXPECTED: "sensitive",
    }))).rejects.toThrow("invalid or unexpected");
    expect(env.AUTH_SECRET).toBe("previous");
    await expect(loadRuntimeSecrets("arn", env, async () => { throw new Error("sensitive"); }))
      .rejects.toThrow("Runtime secret retrieval failed.");
  });
});
