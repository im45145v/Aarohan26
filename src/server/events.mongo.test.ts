import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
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
  it("creates the catalog once and derives full and closed states", async () => {
    const events = await listEvents({}, now);
    expect(events).toHaveLength(16);
    expect(events.find((item) => item.title === "Throwball Women")?.registrationState).toBe("full");
    expect(events.find((item) => item.title === "Chess Mixed")?.registrationState).toBe("closed");
    expect(await getEventBySlug("does-not-exist", now)).toBeNull();
  });
  it("combines day, sport, category, participation, price, venue, open and text", async () => {
    const events = await listEvents(
      {
        day: "2026-12-01",
        sport: "basketball",
        category: "mixed",
        participation: "team",
        price: "paid",
        venue: "courts",
        open: "1",
        q: "3x3",
      },
      now,
    );
    expect(events.map((event) => event.title)).toEqual(["Basketball 3x3 Mixed"]);
    expect((await listEvents({ price: "free", open: "1" }, now)).map((item) => item.title)).toEqual(
      ["Table Tennis Singles Mixed"],
    );
    expect(
      (await listEvents({ day: "2026-12-01", venue: "indoor-hall" }, now)).map(
        (item) => item.title,
      ),
    ).toEqual(["Badminton Singles Men"]);
  });
});
