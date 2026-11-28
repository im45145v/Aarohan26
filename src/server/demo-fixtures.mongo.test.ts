import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { seedCatalog } from "../../scripts/seed-catalog";
import { seedDemoFixtures } from "../../scripts/seed-demo-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/messaging", () => ({ publishRealtime: vi.fn() }));

import { currentUser } from "@/server/current-user";
import { POST as updateScore } from "@/app/api/staff/fixtures/route";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("demo fixture seed", () => {
  const fest = { startDate: "2026-12-01", endDate: "2026-12-03", timeZone: "Asia/Kolkata" };
  const database = `aarohan_fixture_seed_test_${randomUUID().replaceAll("-", "")}`;

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    await connectDb();
    await Promise.all([College.init(), Event.init(), Fixture.init(), Team.init(), User.init()]);
    await College.insertMany([
      { name: "Ranchi", shortName: "Ranchi", slug: "iim-ranchi", city: "Ranchi" },
      { name: "Calcutta", shortName: "Calcutta", slug: "iim-calcutta", city: "Kolkata" },
      { name: "Bodh Gaya", shortName: "Bodh Gaya", slug: "iim-bodh-gaya", city: "Bodh Gaya" },
      { name: "Sambalpur", shortName: "Sambalpur", slug: "iim-sambalpur", city: "Sambalpur" },
      { name: "Shillong", shortName: "Shillong", slug: "iim-shillong", city: "Shillong" },
    ]);
    await seedCatalog(fest);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    vi.unstubAllEnvs();
  });

  it("creates a separate bracket once without replacing staff changes", async () => {
    await seedDemoFixtures(fest);
    const event = await Event.findOne({ slug: "demo-cricket-men" }).lean();
    expect(event?.status).toBe("closed");
    const fixtures = await Fixture.find({ eventId: event!._id })
      .sort({ round: 1, matchNo: 1 })
      .lean();
    expect(fixtures).toHaveLength(7);
    expect(await Team.countDocuments({ eventId: event!._id, status: "confirmed" })).toBe(6);
    expect(fixtures[1].sides.every((side: { teamId?: unknown }) => side.teamId)).toBe(true);
    vi.mocked(currentUser).mockResolvedValue({
      id: String(new mongoose.Types.ObjectId()),
      roles: [{ role: "admin" }],
    });
    const response = await updateScore(
      new Request("http://localhost/api/staff/fixtures", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: String(event!._id),
          round: 1,
          matchNo: 2,
          status: "completed",
          scores: [3, 2],
          winnerSide: 0,
        }),
      }),
    );
    expect(response.status).toBe(200);
    const semifinal = await Fixture.findById(fixtures[1].nextFixtureId).lean();
    expect(semifinal?.sides[1].teamId.toString()).toBe(fixtures[1].sides[0].teamId.toString());
    await seedDemoFixtures(fest);
    expect(await Fixture.countDocuments({ eventId: event!._id })).toBe(7);
    expect((await Fixture.findById(fixtures[1]._id).lean())?.score.sides).toEqual([3, 2]);
    const realCricket = await Event.findOne({ slug: "cricket-men" }).lean();
    expect(await Fixture.countDocuments({ eventId: realCricket!._id })).toBe(0);
  });
});
