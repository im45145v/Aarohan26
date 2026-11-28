import mongoose from "mongoose";
import { loadScriptEnv, getDatabaseEnv, getServerEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { assertDemoTarget, seedDemoFixtures } from "./seed-demo-fixtures";

async function main() {
  await loadScriptEnv();
  const { MONGODB_URI, MONGODB_DB } = getDatabaseEnv();
  const env = getServerEnv();
  assertDemoTarget(MONGODB_URI, MONGODB_DB, env.NODE_ENV);
  await connectDb();
  await seedDemoFixtures({
    startDate: env.FEST_START_DATE,
    endDate: env.FEST_END_DATE,
    timeZone: env.FEST_TIMEZONE,
  });
  console.log("Demo cricket fixtures seeded.");
}

main()
  .catch((error) => {
    console.error("Demo seed failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
