import { startOfZonedDay } from "../src/lib/time";
import { College } from "../src/models/College";
import { FestSettings } from "../src/models/FestSettings";
import { seedCatalog } from "./seed-catalog";
import eventDetails from "../skills/event-context/references/event.json";

export const collegeSeedEntries = eventDetails.colleges.map((name) => ({
  name,
  shortName: name,
  slug: name === "IIM BG" ? "iim-bodh-gaya" : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, ""),
  city: "To be announced",
  registrationEnabled: true,
}));

export async function seedBase(
  fest: { name: string; startDate: string; endDate: string; timeZone: string },
  { isDemo = false }: { isDemo?: boolean } = {},
) {
  await College.init();
  await College.updateMany({}, { $set: { isHost: false, registrationEnabled: false } });
  for (const college of collegeSeedEntries) {
    await College.updateOne(
      { slug: college.slug },
      {
        $set: {
          name: college.name,
          shortName: college.shortName,
          registrationEnabled: true,
        },
        $setOnInsert: { slug: college.slug, city: college.city },
      },
      { upsert: true },
    );
  }
  const host = await College.findOne({ slug: "iim-ranchi" });
  if (!host) throw new Error("Failed to seed the host college.");
  await FestSettings.updateOne(
    { _id: "fest" },
    {
      $setOnInsert: {
        name: fest.name,
        timezone: fest.timeZone,
        startDate: startOfZonedDay(fest.startDate, fest.timeZone),
        endDate: startOfZonedDay(fest.endDate, fest.timeZone),
        hostCollegeId: host._id,
      },
    },
    { upsert: true },
  );
  const settings = await FestSettings.findById("fest");
  if (!settings) throw new Error("Failed to seed fest settings.");
  await College.updateMany({}, { $set: { isHost: false } });
  await College.updateOne({ _id: settings.hostCollegeId }, { $set: { isHost: true } });
  await seedCatalog(fest, { isDemo });
}
