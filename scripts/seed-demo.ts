import mongoose from "mongoose";
import { loadScriptEnv, getDatabaseEnv, getServerEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { User } from "../src/models/User";
import { seedBase } from "./seed-base";
import { seedDemoAttendees } from "./seed-demo-attendees";
import { assertDemoTarget, seedDemoFixtures } from "./seed-demo-fixtures";

async function main() {
  await loadScriptEnv();
  const { MONGODB_URI, MONGODB_DB } = getDatabaseEnv();
  const env = getServerEnv();
  assertDemoTarget(MONGODB_URI, MONGODB_DB, env.NODE_ENV);
  await connectDb();
  await seedBase({
    name: `${env.FEST_NAME} Demo`,
    startDate: env.FEST_START_DATE,
    endDate: env.FEST_END_DATE,
    timeZone: env.FEST_TIMEZONE,
  });
  const attendees = await seedDemoAttendees();
  await seedDemoFixtures({
    startDate: env.FEST_START_DATE,
    endDate: env.FEST_END_DATE,
    timeZone: env.FEST_TIMEZONE,
  });
  const demoUsers = await User.countDocuments({ isDemo: true });
  console.log(
    `Demo seeded: ${demoUsers} fake users (${attendees.participants} participants, ${attendees.staff} staff), ${attendees.registrations} registrations, and cricket fixtures.`,
  );
}

main()
  .catch((error) => {
    console.error("Demo seed failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
