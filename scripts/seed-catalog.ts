import { Event } from "../src/models/Event";
import { Sport } from "../src/models/Sport";
import { Venue } from "../src/models/Venue";
import { eventSchemaForFest } from "../src/lib/event-schema";
import { nextDate, startOfZonedDay } from "../src/lib/time";

const sports = [
  ["Cricket", "cricket"],
  ["Football", "football"],
  ["Basketball", "basketball"],
  ["Volleyball", "volleyball"],
  ["Badminton", "badminton"],
  ["Table Tennis", "table-tennis"],
  ["Chess", "chess"],
  ["Athletics", "athletics"],
  ["Tug of War", "tug-of-war"],
  ["Throwball", "throwball"],
];
const venues = [
  ["Main Ground", "main-ground", "ground", 25, 30],
  ["Indoor Hall", "indoor-hall", "hall", 55, 25],
  ["Courts", "courts", "court", 70, 50],
  ["Track", "track", "track", 30, 70],
  ["Games Room", "games-room", "room", 60, 75],
] as const;

const entries = [
  ["Cricket Men", "cricket", "men", "team", 11, 15, 30000, "main-ground", 0],
  ["Cricket Women", "cricket", "women", "team", 8, 12, 25000, "main-ground", 1],
  ["Football 7-a-side Men", "football", "men", "team", 7, 12, 30000, "main-ground", 1],
  ["Football 7-a-side Women", "football", "women", "team", 7, 12, 30000, "main-ground", 2],
  ["Basketball 3x3 Mixed", "basketball", "mixed", "team", 3, 5, 20000, "courts", 0],
  ["Basketball Men", "basketball", "men", "team", 5, 10, 25000, "courts", 2],
  ["Volleyball Mixed", "volleyball", "mixed", "team", 6, 10, 20000, "courts", 1],
  ["Volleyball Women", "volleyball", "women", "team", 6, 10, 20000, "courts", 2],
  ["Badminton Singles Men", "badminton", "men", "solo", 0, 0, 10000, "indoor-hall", 0],
  ["Badminton Singles Women", "badminton", "women", "solo", 0, 0, 10000, "indoor-hall", 1],
  ["Table Tennis Singles Mixed", "table-tennis", "mixed", "solo", 0, 0, 0, "indoor-hall", 2],
  ["Chess Mixed", "chess", "mixed", "solo", 0, 0, 0, "games-room", 0],
  ["Athletics 100m Men", "athletics", "men", "solo", 0, 0, 5000, "track", 1],
  ["Athletics 100m Women", "athletics", "women", "solo", 0, 0, 5000, "track", 2],
  ["Tug of War Mixed", "tug-of-war", "mixed", "team", 8, 10, 15000, "main-ground", 2],
  ["Throwball Women", "throwball", "women", "team", 7, 10, 20000, "courts", 0],
] as const;

export async function seedCatalog(fest: { startDate: string; endDate: string; timeZone: string }) {
  await Promise.all([Sport.init(), Venue.init(), Event.init()]);
  const sportIds = new Map<string, string>();
  const venueIds = new Map<string, string>();
  for (const [index, [name, slug]] of sports.entries()) {
    const sport = await Sport.findOneAndUpdate(
      { slug },
      { $setOnInsert: { name, slug, iconKey: slug, colorKey: `cat-${(index % 9) + 1}` } },
      { upsert: true, returnDocument: "after" },
    );
    sportIds.set(slug, String(sport._id));
  }
  for (const [name, slug, kind, x, y] of venues) {
    const venue = await Venue.findOneAndUpdate(
      { slug },
      { $setOnInsert: { name, slug, kind, mapPoint: { x, y } } },
      { upsert: true, returnDocument: "after" },
    );
    venueIds.set(slug, String(venue._id));
  }
  const start = startOfZonedDay(fest.startDate, fest.timeZone);
  for (const [
    index,
    [title, sport, category, participation, teamMin, teamMax, feePaise, venue, day],
  ] of entries.entries()) {
    let date = fest.startDate;
    for (let i = 0; i < day; i++) date = nextDate(date);
    const slotStart = new Date(
      startOfZonedDay(date, fest.timeZone).getTime() + (9 + (index % 7)) * 3_600_000,
    );
    const event = eventSchemaForFest(fest).parse({
      sportId: sportIds.get(sport),
      title,
      slug: title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/-$/, ""),
      category,
      participation,
      ...(participation === "team"
        ? { teamMin, teamMax, ...(title === "Basketball 3x3 Mixed" ? { minWomen: 1 } : {}) }
        : {}),
      feePaise,
      feeUnit: participation === "team" ? "per_team" : "per_person",
      ...(participation === "team"
        ? { teamPayment: title === "Basketball 3x3 Mixed" ? "split" : "captain" }
        : {}),
      capacity: 20,
      confirmedCount: title === "Throwball Women" ? 20 : 0,
      heldCount: 0,
      regOpenAt: new Date(start.getTime() - 60 * 86400_000),
      regCloseAt: new Date(start.getTime() + (title === "Chess Mixed" ? -20 : 1) * 86400_000),
      collegeApproval: title === "Cricket Men" || title === "Football 7-a-side Men",
      requiredProfileFields: [],
      eligibility: {},
      slots: [
        {
          start: slotStart,
          end: new Date(slotStart.getTime() + 3_600_000),
          venueId: venueIds.get(venue),
          label: "Event",
        },
      ],
      rules: "Final rules and match format will be confirmed by the organisers.",
      status: "open",
      featured: index === 0,
    });
    // Seed only new records; never reset real registrations or staff edits on re-run.
    await Event.updateOne({ slug: event.slug }, { $setOnInsert: event }, { upsert: true });
  }
}
