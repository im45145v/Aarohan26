import { Event } from "../src/models/Event";
import { Sport } from "../src/models/Sport";
import { eventSchemaForFest } from "../src/lib/event-schema";
import { startOfZonedDay } from "../src/lib/time";
import eventDetails from "../.github/skills/event-context/references/event.json";
import sportsData from "../.github/skills/event-context/references/sports.json";

type Format = (typeof sportsData.sports)[number]["format"];

export const catalogEntries = sportsData.sports.flatMap((sport) =>
  sport.categories.map((category) => ({
    sportName: sport.name,
    sportSlug: sport.slug,
    title: category.label,
    slug: category.id,
    category: category.gender === "mixed-events" ? "open" : category.gender,
    format: sport.format,
    feePaise: eventDetails.feeInr * 100,
  })),
);

function sourceEntry(slug: string, title: string) {
  const entry = catalogEntries.find((item) => item.slug === slug);
  if (!entry) throw new Error(`Missing official category "${slug}" for demo seed.`);
  return { ...entry, title };
}

export const demoCatalogEntries = [
  sourceEntry("cricket-m", "Demo Event Alpha"),
  sourceEntry("basketball-m", "Demo Event Beta"),
  sourceEntry("table-tennis-team", "Demo Event Gamma"),
  sourceEntry("badminton-m", "Demo Event Delta"),
  sourceEntry("badminton-w", "Demo Event Epsilon"),
];

function participationForFormat(format: Format): "solo" | "team" {
  return format === "team-roster" || format === "team-boards" || format === "team-rubbers"
    ? "team"
    : "solo";
}

export function catalogEventSlug(title: string, isDemo: boolean): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-$/, "");
  return isDemo ? `demo-catalog-${slug}` : slug;
}

export function demoCatalogUpsertFilter(
  slug: string,
  existingIsDemo: boolean | null | undefined,
): { slug: string; isDemo: true } {
  if (existingIsDemo !== null && existingIsDemo !== true) {
    throw new Error(`Cannot seed demo event "${slug}": the slug belongs to a non-demo event.`);
  }
  return { slug, isDemo: true };
}

export async function seedCatalog(
  fest: { startDate: string; endDate: string; timeZone: string },
  { isDemo = false }: { isDemo?: boolean } = {},
) {
  await Promise.all([Sport.init(), Event.init()]);
  const sportIds = new Map<string, string>();
  const sportNames = [...new Set(catalogEntries.map((entry) => entry.sportName))];
  for (const [index, name] of sportNames.entries()) {
    const slug = sportsData.sports.find((sport) => sport.name === name)?.slug;
    if (!slug) throw new Error(`Missing official slug for sport "${name}".`);
    const sport = await Sport.findOneAndUpdate(
      { slug },
      { $setOnInsert: { name, slug, iconKey: slug, colorKey: `cat-${(index % 9) + 1}` } },
      { upsert: true, returnDocument: "after" },
    );
    sportIds.set(slug, String(sport._id));
  }

  const start = startOfZonedDay(fest.startDate, fest.timeZone);
  const entries = isDemo ? demoCatalogEntries : catalogEntries;
  for (const [index, entry] of entries.entries()) {
    const title = entry.title;
    const slug = isDemo ? catalogEventSlug(title, true) : entry.slug;
    const participation = participationForFormat(entry.format);
    const event = eventSchemaForFest(fest).parse({
      sportId: sportIds.get(entry.sportSlug),
      title,
      slug,
      category: entry.category,
      participation,
      format: entry.format,
      feePaise: entry.feePaise,
      feeUnit: "per_person",
      capacity: 20,
      confirmedCount: 0,
      heldCount: 0,
      regOpenAt: new Date(start.getTime() - 60 * 86400_000),
      regCloseAt: new Date(start.getTime() + 1 * 86400_000),
      collegeApproval: false,
      requiredProfileFields: [],
      eligibility: {},
      slots: [],
      rules: "To be announced.",
      status: "open",
      featured: index === 0,
    });

    // Seed only new records; never reset registrations or staff edits on re-run.
    if (isDemo) {
      const existing = await Event.findOne({ slug }).select("isDemo").lean<{ isDemo?: boolean }>();
      const filter = demoCatalogUpsertFilter(slug, existing ? existing.isDemo : null);
      await Event.updateOne(filter, { $setOnInsert: { ...event, isDemo: true } }, { upsert: true });
    } else {
      await Event.updateOne({ slug }, { $setOnInsert: event }, { upsert: true });
    }
  }
}
