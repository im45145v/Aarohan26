import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { connectDb } from "@/lib/db";
import { Checkin } from "@/models/Checkin";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { ScanAttempt } from "@/models/ScanAttempt";
import { User } from "@/models/User";
import { syncScans } from "./checkin";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("check-in transactions", () => {
  const database = `aarohan_checkin_test_${randomUUID().replaceAll("-", "")}`;
  const actor = { id: String(new mongoose.Types.ObjectId()), roles: [{ role: "admin" as const }] };

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    await connectDb();
    await Promise.all([Checkin.init(), Registration.init(), ScanAttempt.init(), User.init(), Event.init()]);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  async function ticket() {
    const user = await User.create({ email: `${randomUUID()}@example.test`, name: "Player" });
    const event = await Event.create({
      sportId: new mongoose.Types.ObjectId(), title: "Test", slug: randomUUID(),
      category: "mixed", participation: "solo", feePaise: 0, feeUnit: "per_person",
      capacity: 5, regOpenAt: new Date(Date.now() - 60000),
      regCloseAt: new Date(Date.now() + 60000), status: "open", rules: "Test",
    });
    const qrToken = randomUUID().replaceAll("-", "");
    const registration = await Registration.create({
      userId: user._id, eventId: event._id, collegeId: new mongoose.Types.ObjectId(),
      status: "confirmed", qrToken,
    });
    return { event, registration, qrToken };
  }

  function scan(eventId: unknown, ticketToken: string, scannedAt: Date) {
    return {
      clientScanId: randomUUID(), eventId: String(eventId), ticketToken,
      method: "qr", gate: "Gate", scannedAt,
    };
  }

  it("keeps the earliest offline scan across concurrent syncs and retries", async () => {
    const { event, registration, qrToken } = await ticket();
    const now = Date.now();
    const scans = [3000, 1000, 2000].map((offset) => scan(event._id, qrToken, new Date(now - offset)));
    await Promise.all(scans.map((item) => syncScans(actor, { scans: [item] })));
    const checkin = await Checkin.findOne({ registrationId: registration._id }).lean();
    const updated = await Registration.findById(registration._id).lean();
    expect(checkin?.scannedAt.getTime()).toBe(now - 3000);
    expect(updated?.checkedInAt?.getTime()).toBe(now - 3000);
    expect(await ScanAttempt.countDocuments({ registrationId: registration._id })).toBe(3);
    const repeated = await syncScans(actor, { scans: [scans[0]] });
    expect(repeated.results[0].result).toBe((await ScanAttempt.findOne({ clientScanId: scans[0].clientScanId }).lean())?.result);
  });

  it("rolls back check-in and registration when recording the scan fails", async () => {
    const { event, registration, qrToken } = await ticket();
    const create = vi.spyOn(ScanAttempt, "create").mockImplementationOnce(async () => {
      throw new Error("storage failed");
    });
    try {
      await expect(syncScans(actor, { scans: [scan(event._id, qrToken, new Date())] })).rejects.toThrow("storage failed");
    } finally {
      create.mockRestore();
    }
    expect(await Checkin.countDocuments({ registrationId: registration._id })).toBe(0);
    expect((await Registration.findById(registration._id).lean())?.checkedInAt).toBeUndefined();
  });

  it("deduplicates concurrent retries and repairs a legacy missing check-in time", async () => {
    const { event, registration, qrToken } = await ticket();
    const item = scan(event._id, qrToken, new Date());
    const results = await Promise.all([
      syncScans(actor, { scans: [item] }),
      syncScans(actor, { scans: [item] }),
    ]);
    expect(results.map((result) => result.results[0].result)).toEqual(["accepted", "accepted"]);
    expect(await ScanAttempt.countDocuments({ clientScanId: item.clientScanId })).toBe(1);
    await Registration.updateOne({ _id: registration._id }, { $unset: { checkedInAt: 1 } });
    const duplicate = await syncScans(actor, { scans: [scan(event._id, qrToken, new Date())] });
    expect(duplicate.results[0].result).toBe("duplicate");
    expect((await Registration.findById(registration._id).lean())?.checkedInAt?.getTime())
      .toBe(item.scannedAt.getTime());
  });

  it("does not accept a scan when the ticket is refunded during the transaction", async () => {
    const { event, registration, qrToken } = await ticket();
    const findOne = Checkin.findOne.bind(Checkin);
    const spy = vi.spyOn(Checkin, "findOne").mockImplementationOnce((...args) =>
      findOne(...args).pre(async () => {
        await Registration.updateOne(
          { _id: registration._id },
          { $set: { status: "refunded" }, $unset: { qrToken: 1 } },
        );
      }),
    );
    try {
      const result = await syncScans(actor, { scans: [scan(event._id, qrToken, new Date())] });
      expect(result.results[0].result).toBe("void");
    } finally {
      spy.mockRestore();
    }
    expect(await Checkin.countDocuments({ registrationId: registration._id })).toBe(0);
    expect((await Registration.findById(registration._id).lean())?.checkedInAt).toBeUndefined();
  });
});
