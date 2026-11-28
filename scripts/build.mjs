import { spawnSync } from "node:child_process";

const defaults = {
  APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  FEST_NAME: "Aarohan26",
  FEST_TIMEZONE: "Asia/Kolkata",
  FEST_START_DATE: "2026-12-01",
  FEST_END_DATE: "2026-12-03",
  ALLOW_MOCK_NOW: "false",
};

for (const [name, value] of Object.entries(defaults)) {
  if (!process.env[name]) process.env[name] = value;
}

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const inventory = spawnSync(pnpm, ["exec", "vitest", "run", "tests/authz-inventory.test.ts"], {
  stdio: "inherit",
  env: process.env,
});
if (inventory.status !== 0) process.exit(inventory.status ?? 1);

const build = spawnSync(pnpm, ["exec", "next", "build", "--webpack"], {
  stdio: "inherit",
  env: process.env,
});
process.exit(build.status ?? 1);
