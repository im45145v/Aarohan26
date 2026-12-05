import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { loadScriptEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { Event } from "../src/models/Event";
import sportsData from "../.github/skills/event-context/references/sports.json";

const officialSlugs = new Set(
  sportsData.sports.flatMap((sport) => sport.categories.map((category) => category.id)),
);

type CatalogRecord = {
  _id: mongoose.Types.ObjectId | string;
  slug: string;
  title: string;
  status: string;
  isDemo?: boolean;
};

export function findObsoleteNonDemoEvents(events: CatalogRecord[]): CatalogRecord[] {
  return events.filter((event) => event.isDemo !== true && !officialSlugs.has(event.slug));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply") || args.length > 1) {
    throw new Error("Usage: pnpm catalog:cleanup [--apply]");
  }
  const apply = args.includes("--apply");
  await loadScriptEnv();
  await connectDb();

  const existing = await Event.find({ isDemo: { $ne: true } })
    .select("_id slug title status isDemo")
    .sort({ slug: 1 })
    .lean<CatalogRecord[]>();
  const obsolete = findObsoleteNonDemoEvents(existing);
  if (obsolete.length === 0) {
    console.log("No non-demo events outside the official sports categories were found.");
    return;
  }

  console.log("Non-demo events outside the official sports categories:");
  for (const event of obsolete) console.log(`- ${event.slug}: ${event.title} (${event.status})`);
  if (!apply) {
    console.log(
      "Dry run only. Pass --apply to archive these events; related records are retained.",
    );
    return;
  }

  const result = await Event.updateMany(
    {
      _id: { $in: obsolete.map((event) => event._id) },
      isDemo: { $ne: true },
      slug: { $nin: [...officialSlugs] },
    },
    { $set: { status: "archived" } },
    { runValidators: true },
  );
  console.log(`Archived ${result.modifiedCount} obsolete non-demo event(s).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main()
    .catch((error) => {
      console.error(
        "Catalog cleanup failed:",
        error instanceof Error ? error.message : "Unknown error",
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
