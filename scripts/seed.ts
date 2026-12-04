import mongoose from "mongoose";
import { loadScriptEnv, getServerEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { seedBase } from "./seed-base";

async function main() {
  await loadScriptEnv();
  const env = getServerEnv();
  await connectDb();
  await seedBase({
    name: env.FEST_NAME,
    startDate: env.FEST_START_DATE,
    endDate: env.FEST_END_DATE,
    timeZone: env.FEST_TIMEZONE,
  });
  console.log("Colleges seeded.");
}
main()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
