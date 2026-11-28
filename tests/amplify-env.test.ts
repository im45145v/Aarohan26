import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Amplify runtime environment file", () => {
  it("writes only explicitly allowed non-secret configuration", () => {
    const directory = mkdtempSync(join(tmpdir(), "aarohan-env-"));
    try {
      execFileSync(process.execPath, [resolve("scripts/write-amplify-env.mjs")], {
        cwd: directory,
        env: {
          NODE_ENV: "test",
          APP_SECRETS_ARN: "arn:aws:secretsmanager:ap-south-1:123456789012:secret:test",
          APP_URL: "https://staging.example.test",
          MONGODB_URI: "sensitive-database-uri",
          AUTH_SECRET: "sensitive-auth-secret",
        },
      });
      const file = readFileSync(join(directory, ".env.production"), "utf8");
      expect(file).toContain("APP_SECRETS_ARN=");
      expect(file).toContain("APP_URL=");
      expect(file).not.toContain("sensitive");
      expect(file).not.toContain("MONGODB_URI");
      expect(file).not.toContain("AUTH_SECRET");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.each(["https://example.test/$SECRET", "https://example.test/\ninjected=true"])(
    "rejects unsafe values without creating an artifact",
    (value) => {
      const directory = mkdtempSync(join(tmpdir(), "aarohan-env-"));
      try {
        expect(() =>
          execFileSync(process.execPath, [resolve("scripts/write-amplify-env.mjs")], {
            cwd: directory,
            env: { NODE_ENV: "test", APP_SECRETS_ARN: "test-arn", APP_URL: value },
            stdio: "pipe",
          }),
        ).toThrow();
        expect(() => readFileSync(join(directory, ".env.production"))).toThrow();
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
  );

  it("does not overwrite an existing environment file", () => {
    const directory = mkdtempSync(join(tmpdir(), "aarohan-env-"));
    try {
      const path = join(directory, ".env.production");
      writeFileSync(path, "existing");
      expect(() =>
        execFileSync(process.execPath, [resolve("scripts/write-amplify-env.mjs")], {
          cwd: directory,
          env: { NODE_ENV: "test", APP_SECRETS_ARN: "test-arn" },
          stdio: "pipe",
        }),
      ).toThrow();
      expect(readFileSync(path, "utf8")).toBe("existing");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
