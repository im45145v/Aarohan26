import { describe, expect, it } from "vitest";
import { getFestWindow, getNow, getPhase, MOCK_NOW_STORAGE_KEY, type FestWindow } from "./clock";

const window: FestWindow = {
  startDate: "2026-12-01",
  endDate: "2026-12-03",
  timeZone: "Asia/Kolkata",
};
const at = (iso: string) => getPhase(new Date(iso), window);

describe("getPhase", () => {
  it("is teaser more than 14 days before the start", () => {
    expect(at("2026-10-01T00:00:00Z")).toBe("teaser");
    expect(at("2026-11-16T18:29:59Z")).toBe("teaser");
  });

  describe("official fest window", () => {
    it("uses the announced three-day schedule in Asia/Kolkata", () => {
      expect(getFestWindow()).toEqual({
        startDate: "2026-12-25",
        endDate: "2026-12-27",
        timeZone: "Asia/Kolkata",
      });
    });
  });

  it("is pre from 14 days before until the first fest day starts (IST midnight)", () => {
    expect(at("2026-11-16T18:30:00Z")).toBe("pre");
    expect(at("2026-11-30T18:29:59Z")).toBe("pre");
  });

  it("is live from the start of the first day through the end of the last day in IST", () => {
    expect(at("2026-11-30T18:30:00Z")).toBe("live");
    expect(at("2026-12-02T04:30:00Z")).toBe("live");
    expect(at("2026-12-03T18:29:59Z")).toBe("live");
  });

  it("is post after the last fest day ends", () => {
    expect(at("2026-12-03T18:30:00Z")).toBe("post");
    expect(at("2027-01-01T00:00:00Z")).toBe("post");
  });
});

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("getNow", () => {
  const real = new Date("2026-11-28T00:00:00Z");

  it("ignores mockNow unless allowed", () => {
    const storage = fakeStorage();
    const now = getNow({
      allowMockNow: false,
      search: "?mockNow=2026-12-02T04:30:00Z",
      storage,
      real,
    });
    expect(now).toEqual(real);
    expect(storage.getItem(MOCK_NOW_STORAGE_KEY)).toBeNull();
  });

  it("uses and persists mockNow when allowed", () => {
    const storage = fakeStorage();
    const now = getNow({
      allowMockNow: true,
      search: "?mockNow=2026-12-02T04:30:00Z",
      storage,
      real,
    });
    expect(now.toISOString()).toBe("2026-12-02T04:30:00.000Z");
    expect(getNow({ allowMockNow: true, search: "", storage, real }).toISOString()).toBe(
      "2026-12-02T04:30:00.000Z",
    );
  });

  it("clears with an empty param and ignores invalid dates", () => {
    const storage = fakeStorage({ [MOCK_NOW_STORAGE_KEY]: "2026-12-02T04:30:00.000Z" });
    expect(getNow({ allowMockNow: true, search: "?mockNow=nope", storage, real })).toEqual(real);
    expect(getNow({ allowMockNow: true, search: "?mockNow=", storage, real })).toEqual(real);
    expect(getNow({ allowMockNow: true, search: "", storage, real })).toEqual(real);
  });
});
