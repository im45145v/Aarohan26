import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { loadScriptEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { Event } from "../src/models/Event";
import { Registration } from "../src/models/Registration";
import { Sport } from "../src/models/Sport";
import { catalogEntries } from "./seed-catalog";

type ExistingEvent = {
  _id: mongoose.Types.ObjectId;
  slug: string;
  updatedAt: Date;
  sportId: mongoose.Types.ObjectId;
  title: string;
  category: string;
  participation: string;
  format?: string;
  feePaise: number;
  feeUnit: string;
  status: string;
  confirmedCount: number;
  heldCount: number;
  teamMin?: number;
  teamMax?: number;
  minWomen?: number;
  capacity?: number;
  regOpenAt?: Date;
  regCloseAt?: Date;
  slots?: unknown[];
};

export function catalogMigrationPlan(
  event: ExistingEvent,
  entry: (typeof catalogEntries)[number],
  sportId: mongoose.Types.ObjectId,
  registrationCount: number,
) {
  const set = {
    sportId,
    title: entry.title,
    category: entry.category,
    participation: entry.format === "team-roster" || entry.format === "team-boards" || entry.format === "team-rubbers"
      ? "team"
      : "solo",
    format: entry.format,
    feePaise: 79900,
    feeUnit: "per_person",
    status: "draft",
  };
  const unset = ["teamMin", "teamMax", "minWomen", "capacity", "regOpenAt", "regCloseAt", "slots"]
    .filter((key) => key in event);
  const changed = Object.entries(set).some(([key, value]) => {
    const current = event[key as keyof ExistingEvent];
    return key === "sportId" ? String(current) !== String(value) : current !== value;
  }) || unset.length > 0;
  const needsManualReview = registrationCount > 0 || event.confirmedCount > 0 || event.heldCount > 0;
  return { set, unset, changed, needsManualReview };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply") || args.length > 1)
    throw new Error("Usage: pnpm catalog:migrate [--apply]");
  const apply = args.includes("--apply");
  await loadScriptEnv();
  await connectDb();

  const official = new Map(catalogEntries.map((entry) => [entry.slug, entry]));
  const [events, sports, registrationCounts] = await Promise.all([
    Event.find({ slug: { $in: [...official.keys()] }, isDemo: { $ne: true } })
      .select("slug updatedAt sportId title category participation format feePaise feeUnit status confirmedCount heldCount teamMin teamMax minWomen capacity regOpenAt regCloseAt slots")
      .lean<ExistingEvent[]>(),
    Sport.find().select("_id slug").lean<{ _id: mongoose.Types.ObjectId; slug: string }[]>(),
    Registration.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { eventId: { $in: await Event.distinct("_id", { slug: { $in: [...official.keys()] }, isDemo: { $ne: true } }) } } },
      { $group: { _id: "$eventId", count: { $sum: 1 } } },
    ]),
  ]);
  const sportIds = new Map(sports.map((sport) => [sport.slug, sport._id]));
  const counts = new Map(registrationCounts.map((row) => [String(row._id), row.count]));
  let updated = 0;
  let manualReview = 0;

  for (const event of events) {
    const entry = official.get(event.slug);
    const sportId = entry && sportIds.get(entry.sportSlug);
    if (!entry || !sportId) continue;
    const plan = catalogMigrationPlan(event, entry, sportId, counts.get(String(event._id)) ?? 0);
    if (!plan.changed) continue;
    console.log(JSON.stringify({
      slug: event.slug,
      decision: plan.needsManualReview ? "manual-review" : apply ? "apply" : "dry-run",
      before: {
        title: event.title,
        feePaise: event.feePaise,
        feeUnit: event.feeUnit,
        teamMin: event.teamMin,
        teamMax: event.teamMax,
        capacity: event.capacity,
        regOpenAt: event.regOpenAt,
        regCloseAt: event.regCloseAt,
        slots: event.slots,
        status: event.status,
      },
      after: { ...plan.set, sportId: String(plan.set.sportId), unset: plan.unset },
    }));
    if (plan.needsManualReview) {
      manualReview++;
      continue;
    }
    if (!apply) continue;
    const result = await Event.updateOne(
      { _id: event._id, slug: event.slug, updatedAt: event.updatedAt, isDemo: { $ne: true } },
      { $set: plan.set, ...(plan.unset.length ? { $unset: Object.fromEntries(plan.unset.map((key) => [key, ""])) } : {}) },
      { runValidators: true },
    );
    if (!result.modifiedCount) {
      console.warn(JSON.stringify({ slug: event.slug, decision: "concurrent-change-skipped" }));
      continue;
    }
    updated++;
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", updated, manualReview }));
  if (!apply) console.log("Dry run only. Pass --apply to update unregistered official events.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main()
    .catch((error) => {
      console.error("Catalog migration failed:", error instanceof Error ? error.message : "Unknown error");
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}