import mongoose from "mongoose";
import { loadScriptEnv, getServerEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { getFestWindow } from "../src/lib/clock";
import { seedBase } from "./seed-base";

async function main() {
  await loadScriptEnv();
  const env = getServerEnv();
  const fest = getFestWindow();
  await connectDb();
  await seedBase({
    name: env.FEST_NAME,
    startDate: fest.startDate,
    endDate: fest.endDate,
    timeZone: fest.timeZone,
  });
  console.log("Colleges seeded.");
}
main()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
