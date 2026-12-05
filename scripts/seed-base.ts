import { startOfZonedDay } from "../src/lib/time";
import { College } from "../src/models/College";
import { FestSettings } from "../src/models/FestSettings";
import { seedCatalog } from "./seed-catalog";

export const colleges = [
  { name: "IIM Ranchi", shortName: "IIM Ranchi", slug: "iim-ranchi", city: "Ranchi" },
  {
    name: "IIM Bodh Gaya",
    shortName: "IIM BG",
    slug: "iim-bodh-gaya",
    city: "Bodh Gaya",
  },
  {
    name: "IIM Raipur",
    shortName: "IIM Raipur",
    slug: "iim-raipur",
    city: "TBA",
  },
  {
    name: "IIM Guwahati",
    shortName: "IIM Guwahati",
    slug: "iim-guwahati",
    city: "TBA",
  },
  {
    name: "IIM Sambalpur",
    shortName: "IIM Sambalpur",
    slug: "iim-sambalpur",
    city: "Sambalpur",
  },
];

export async function seedBase(
  fest: { name: string; startDate: string; endDate: string; timeZone: string },
  { isDemo = false }: { isDemo?: boolean } = {},
) {
  await College.init();
  for (const college of colleges) {
    await College.updateOne({ slug: college.slug }, { $set: college }, { upsert: true });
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
