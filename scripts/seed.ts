import mongoose from "mongoose";
import { loadScriptEnv, getServerEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { startOfZonedDay } from "../src/lib/time";
import { College } from "../src/models/College";
import { FestSettings } from "../src/models/FestSettings";
import { seedCatalog } from "./seed-catalog";

const colleges = [
  { name: "IIM Ranchi", shortName: "IIM Ranchi", slug: "iim-ranchi", city: "Ranchi" },
  { name: "IIM Calcutta", shortName: "IIM Calcutta", slug: "iim-calcutta", city: "Kolkata" },
  { name: "IIM Bodh Gaya", shortName: "IIM Bodh Gaya", slug: "iim-bodh-gaya", city: "Bodh Gaya" },
  { name: "IIM Sambalpur", shortName: "IIM Sambalpur", slug: "iim-sambalpur", city: "Sambalpur" },
  { name: "IIM Shillong", shortName: "IIM Shillong", slug: "iim-shillong", city: "Shillong" },
];

async function main() {
  await loadScriptEnv();
  const env = getServerEnv();
  await connectDb();
  await College.init();
  for (const college of colleges) {
    await College.updateOne({ slug: college.slug }, { $set: college }, { upsert: true });
  }
  // IIM Ranchi is the initial placeholder host; it can be changed in FestSettings.
  const host = await College.findOne({ slug: "iim-ranchi" });
  await FestSettings.updateOne(
    { _id: "fest" },
    {
      $setOnInsert: {
        name: env.FEST_NAME,
        timezone: env.FEST_TIMEZONE,
        startDate: startOfZonedDay(env.FEST_START_DATE, env.FEST_TIMEZONE),
        endDate: startOfZonedDay(env.FEST_END_DATE, env.FEST_TIMEZONE),
        hostCollegeId: host._id,
      },
    },
    { upsert: true },
  );
  const settings = await FestSettings.findById("fest");
  await College.updateMany({}, { $set: { isHost: false } });
  await College.updateOne({ _id: settings.hostCollegeId }, { $set: { isHost: true } });
  await seedCatalog({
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
