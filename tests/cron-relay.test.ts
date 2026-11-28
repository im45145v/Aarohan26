import { describe, expect, it, vi } from "vitest";
import { runCronRelay } from "../infra/cron-relay";

const environment = { APP_ORIGIN: "https://staging.example.test", CRON_SECRET_ARN: "secret-arn" };

describe("scheduled cron relay", () => {
  it("retrieves the secret at runtime and posts only to an allowed job", async () => {
    const getSecret = vi.fn(async () => "test-secret");
    const request = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    await expect(runCronRelay({ job: "reminders" }, environment, { getSecret, request }))
      .resolves.toEqual({ job: "reminders", status: 200 });
    expect(getSecret).toHaveBeenCalledWith("secret-arn");
    expect(request).toHaveBeenCalledWith(
      new URL("https://staging.example.test/api/cron/reminders"),
      expect.objectContaining({ method: "POST", headers: { "x-cron-secret": "test-secret" }, redirect: "error" }),
    );
  });

  it("rejects unsafe origins and arbitrary target paths before reading the secret", async () => {
    const getSecret = vi.fn(async () => "test-secret");
    const request = vi.fn<typeof fetch>();
    await expect(runCronRelay({ job: "../private" }, environment, { getSecret, request })).rejects.toThrow();
    await expect(runCronRelay({ job: "reconcile" }, { ...environment, APP_ORIGIN: "https://other.example/path" },
      { getSecret, request })).rejects.toThrow("HTTPS origin");
    expect(getSecret).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("fails safely on secret retrieval, redirects and non-success responses", async () => {
    const getSecret = vi.fn(async () => "test-secret");
    const request = vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }));
    await expect(runCronRelay({ job: "expire-holds" }, environment, { getSecret, request }))
      .rejects.toThrow("HTTP 500");
    request.mockRejectedValueOnce(new Error("sensitive network error"));
    await expect(runCronRelay({ job: "reminders" }, environment, { getSecret, request }))
      .rejects.toThrow("Cron request failed: reminders.");
    getSecret.mockRejectedValueOnce(new Error("sensitive secret"));
    await expect(runCronRelay({ job: "reminders" }, environment, { getSecret, request }))
      .rejects.toThrow("Could not retrieve the cron secret.");
  });
});
