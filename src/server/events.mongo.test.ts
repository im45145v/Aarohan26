import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { seedCatalog } from "../../scripts/seed-catalog";
import { getEventBySlug, listEvents } from "./events";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("seeded catalog", () => {
  const fest = { startDate: "2026-12-01", endDate: "2026-12-03", timeZone: "Asia/Kolkata" };
  const database = `aarohan_catalog_test_${randomUUID().replaceAll("-", "")}`;
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", fest.timeZone);
    vi.stubEnv("FEST_START_DATE", fest.startDate);
    vi.stubEnv("FEST_END_DATE", fest.endDate);
    vi.stubEnv("ALLOW_MOCK_NOW", "true");
    await connectDb();
    await seedCatalog(fest);
    await seedCatalog(fest);
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  const now = "2026-11-25T00:00:00Z";
  it("creates exactly the official 15 categories as unconfigured drafts", async () => {
    const records = await Event.find({}).lean();
    expect(records).toHaveLength(15);
    expect(records.every((event) => event.status === "draft")).toBe(true);
    expect(records.every((event) => event.capacity === undefined)).toBe(true);
    expect(records.every((event) => event.regOpenAt === undefined && event.regCloseAt === undefined)).toBe(true);
    expect((await listEvents({}, now))).toHaveLength(0);
    expect(await getEventBySlug("does-not-exist", now)).toBeNull();
  });
  it("lists only configured events matching official catalog filters", async () => {
    await Event.updateOne(
      { slug: "cricket-m" },
      {
        $set: {
          status: "open",
          capacity: 20,
          regOpenAt: new Date("2026-11-01T00:00:00Z"),
          regCloseAt: new Date("2026-11-30T00:00:00Z"),
        },
      },
    );
    const events = await listEvents(
      { sport: "cricket", category: "M", participation: "team", price: "paid", open: "1", q: "cricket" },
      now,
    );
    expect(events.map((event) => event.title)).toEqual(["Cricket (M)"]);
    expect((await listEvents({ day: "2026-12-25" }, now)).map((event) => event.title)).toEqual([]);
  });
});
