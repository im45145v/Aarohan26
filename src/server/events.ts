import { z } from "zod";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { getFestWindow, getNow } from "@/lib/clock";
import { getServerEnv } from "@/lib/env";
import { nextDate, startOfZonedDay } from "@/lib/time";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { registrationState, type RegistrationState } from "@/lib/registration-state";
import { Event } from "@/models/Event";
import { Sport } from "@/models/Sport";
import { Venue } from "@/models/Venue";

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
export const filterSchema = z.object({
  day: z.iso.date().optional(),
  sport: slug.optional(),
  category: z.enum(["M", "W", "open", "men", "women", "mixed"]).optional(),
  participation: z.enum(["solo", "team"]).optional(),
  price: z.enum(["free", "paid"]).optional(),
  venue: slug.optional(),
  open: z.literal("1").optional(),
  q: z.string().trim().max(100).optional(),
});
export type EventFilters = z.infer<typeof filterSchema>;
export type CatalogSport = { id: string; name: string; slug: string; colorKey: string };
export type CatalogVenue = {
  id: string;
  name: string;
  slug: string;
  kind: string;
  notes?: string;
  mapPoint?: { x: number; y: number };
};
export type CatalogEvent = {
  id: string;
  slug: string;
  title: string;
  sport: CatalogSport;
  category: "M" | "W" | "open" | "men" | "women" | "mixed";
  participation: "solo" | "team";
  format?: "team-roster" | "team-boards" | "team-rubbers" | "individual-draw" | "track-field";
  teamMin?: number;
  teamMax?: number;
  minWomen?: number;
  feeLabel: string;
  capacity?: number;
  remaining?: number;
  registrationState: RegistrationState;
  regOpenAt?: string;
  regCloseAt?: string;
  collegeApproval: boolean;
  eligibility: { colleges: string[]; programmes: string[] };
  slots: { start: string; end: string; venue: CatalogVenue; label?: string }[];
  description?: string;
  rules: string;
  featured: boolean;
};
type RawSport = { _id: Types.ObjectId; name: string; slug: string; colorKey: string };
type RawVenue = {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  kind: string;
  notes?: string;
  mapPoint?: { x: number; y: number };
};
type RawEvent = {
  _id: Types.ObjectId;
  slug: string;
  title: string;
  sportId: Types.ObjectId;
  category: CatalogEvent["category"];
  participation: CatalogEvent["participation"];
  format?: CatalogEvent["format"];
  teamMin?: number;
  teamMax?: number;
  minWomen?: number;
  feePaise: number;
  feeUnit: "per_team" | "per_person";
  capacity?: number;
  confirmedCount: number;
  heldCount: number;
  regOpenAt?: Date;
  regCloseAt?: Date;
  status: string;
  collegeApproval: boolean;
  eligibility?: { colleges?: Types.ObjectId[]; programmes?: string[] };
  slots: { start: Date; end: Date; venueId: Types.ObjectId; label?: string }[];
  description?: string;
  rules: string;
  featured: boolean;
};
import { formatMoney } from "@/lib/money";
import { College } from "@/models/College";

export async function listSports(): Promise<CatalogSport[]> {
  await connectDb();
  const rows = await Sport.find().sort({ name: 1 }).lean<RawSport[]>();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.name,
    slug: row.slug,
    colorKey: row.colorKey,
  }));
}
export async function listVenues(): Promise<CatalogVenue[]> {
  await connectDb();
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const rows = await Venue.find(demoFilter).sort({ name: 1 }).lean<RawVenue[]>();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.name,
    slug: row.slug,
    kind: row.kind,
    notes: row.notes,
    mapPoint: row.mapPoint,
  }));
}
function clock(mockNow?: string) {
  const env = getServerEnv();
  return getNow({
    allowMockNow: env.ALLOW_MOCK_NOW,
    search: mockNow ? `?mockNow=${encodeURIComponent(mockNow)}` : "",
    storage: null,
  });
}
async function loadCatalog(mockNow?: string): Promise<CatalogEvent[]> {
  await connectDb();
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const [events, sports, venues, colleges] = await Promise.all([
    Event.find({ status: { $in: ["open", "closed"] }, ...demoFilter })
      .sort({ "slots.start": 1, title: 1 })
      .lean<RawEvent[]>(),
    listSports(),
    listVenues(),
    College.find({}, { name: 1 }).lean<{ _id: Types.ObjectId; name: string }[]>(),
  ]);
  const sportMap = new Map(sports.map((sport) => [sport.id, sport]));
  const venueMap = new Map(venues.map((venue) => [venue.id, venue]));
  const collegeMap = new Map(colleges.map((college) => [String(college._id), college.name]));
  const now = clock(mockNow);
  const fest = getFestWindow();
  const firstDay = startOfZonedDay(fest.startDate, fest.timeZone);
  const dayAfterLast = startOfZonedDay(nextDate(fest.endDate), fest.timeZone);
  return events.map((event) => {
    const sport = sportMap.get(String(event.sportId));
    if (!sport) throw new Error(`Event ${event.slug} references a missing sport.`);
    const slots = event.slots
      .filter((slot) => slot.start >= firstDay && slot.end <= dayAfterLast)
      .map((slot) => {
        const venue = venueMap.get(String(slot.venueId));
        if (!venue) throw new Error(`Event ${event.slug} references a missing venue.`);
        return {
          start: slot.start.toISOString(),
          end: slot.end.toISOString(),
          venue,
          label: slot.label,
        };
      });
    const feeLabel =
      event.feePaise === 0
        ? "Free"
        : `${formatMoney(event.feePaise)} per ${event.feeUnit === "per_team" ? "team" : "person"}`;
    return {
      id: String(event._id),
      slug: event.slug,
      title: event.title,
      sport,
      category: event.category,
      participation: event.participation,
      format: event.format,
      teamMin: event.teamMin,
      teamMax: event.teamMax,
      minWomen: event.minWomen,
      feeLabel,
      capacity: event.capacity,
      remaining:
        event.capacity === undefined
          ? undefined
          : Math.max(0, event.capacity - event.confirmedCount - event.heldCount),
      registrationState: registrationState(event, now),
      regOpenAt: event.regOpenAt?.toISOString(),
      regCloseAt: event.regCloseAt?.toISOString(),
      collegeApproval: event.collegeApproval,
      eligibility: {
        colleges: (event.eligibility?.colleges || []).map(
          (id) => collegeMap.get(String(id)) || "Unknown college",
        ),
        programmes: event.eligibility?.programmes || [],
      },
      slots,
      description: event.description,
      rules: event.rules,
      featured: event.featured,
    };
  });
}
export async function listEvents(
  filters: EventFilters = {},
  mockNow?: string,
): Promise<CatalogEvent[]> {
  const parsed = filterSchema.parse(filters);
  const timezone = getFestWindow().timeZone;
  const start = parsed.day ? startOfZonedDay(parsed.day, timezone).getTime() : 0;
  const end = parsed.day ? startOfZonedDay(nextDate(parsed.day), timezone).getTime() : 0;
  return (await loadCatalog(mockNow)).filter((event) => {
    if (parsed.sport && event.sport.slug !== parsed.sport) return false;
    if (parsed.category && event.category !== parsed.category) return false;
    if (parsed.participation && event.participation !== parsed.participation) return false;
    if (parsed.price && (event.feeLabel === "Free") !== (parsed.price === "free")) return false;
    if (parsed.open && !["open", "closing_soon"].includes(event.registrationState)) return false;
    if (
      parsed.q &&
      !`${event.title} ${event.sport.name}`.toLowerCase().includes(parsed.q.toLowerCase())
    )
      return false;
    if (
      (parsed.day || parsed.venue) &&
      !event.slots.some(
        (slot) =>
          (!parsed.day ||
            (new Date(slot.start).getTime() >= start && new Date(slot.start).getTime() < end)) &&
          (!parsed.venue || slot.venue.slug === parsed.venue),
      )
    )
      return false;
    return true;
  });
}
export async function getEventBySlug(
  value: string,
  mockNow?: string,
): Promise<CatalogEvent | null> {
  if (!slug.safeParse(value).success) return null;
  return (await loadCatalog(mockNow)).find((event) => event.slug === value) || null;
}
