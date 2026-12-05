import { describe, expect, it } from "vitest";
import { eventSchemaForFest } from "./event-schema";
import { registrationState } from "./registration-state";

const schema = eventSchemaForFest({
  startDate: "2026-12-01",
  endDate: "2026-12-03",
  timeZone: "Asia/Kolkata",
});
const event = {
  sportId: "0123456789abcdef01234567",
  title: "Mixed team",
  slug: "mixed-team",
  category: "mixed",
  participation: "team",
  teamMin: 3,
  teamMax: 5,
  minWomen: 1,
  feePaise: 10000,
  feeUnit: "per_team",
  capacity: 10,
  regOpenAt: new Date("2026-11-01T00:00:00Z"),
  regCloseAt: new Date("2026-11-30T00:00:00Z"),
  slots: [
    {
      start: new Date("2026-12-01T04:30:00Z"),
      end: new Date("2026-12-01T05:30:00Z"),
      venueId: "0123456789abcdef01234567",
    },
  ],
  rules: "Play fairly.",
  status: "open",
};
describe("event validation", () => {
  it("accepts team events with TBA sizes and rejects incomplete or reversed sizes", () => {
    expect(schema.safeParse(event).success).toBe(true);
    expect(schema.safeParse({ ...event, slots: [] }).success).toBe(true);
    expect(
      schema.safeParse({
        ...event,
        teamMin: undefined,
        teamMax: undefined,
        minWomen: undefined,
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ ...event, teamMin: 5, teamMax: 3 }).success).toBe(false);
    expect(schema.safeParse({ ...event, teamMin: undefined }).success).toBe(false);
  });
  it("keeps undecided registration configuration empty and prevents opening", () => {
    const tba = {
      ...event,
      status: "draft",
      capacity: undefined,
      regOpenAt: undefined,
      regCloseAt: undefined,
    };
    expect(schema.safeParse(tba).success).toBe(true);
    expect(schema.safeParse({ ...tba, status: "open" }).success).toBe(false);
    expect(schema.safeParse({ ...tba, regOpenAt: event.regOpenAt }).success).toBe(false);
  });
  it("accepts official category values and competition formats", () => {
    expect(schema.safeParse({ ...event, category: "open", format: "team-boards" }).success).toBe(
      true,
    );
    expect(
      schema.safeParse({
        ...event,
        category: "M",
        format: "team-roster",
        minWomen: undefined,
      }).success,
    ).toBe(true);
  });
  it("rejects team fields on solo events, negative prices and reversed registration dates", () => {
    expect(schema.safeParse({ ...event, participation: "solo" }).success).toBe(false);
    expect(schema.safeParse({ ...event, feePaise: -1 }).success).toBe(false);
    expect(schema.safeParse({ ...event, regCloseAt: event.regOpenAt }).success).toBe(false);
  });
  it("checks fest day boundaries in the event timezone", () => {
    const slot = event.slots[0];
    expect(
      schema.safeParse({ ...event, slots: [{ ...slot, start: new Date("2026-11-30T18:29:59Z") }] })
        .success,
    ).toBe(false);
    expect(
      schema.safeParse({ ...event, slots: [{ ...slot, end: new Date("2026-12-03T18:30:01Z") }] })
        .success,
    ).toBe(false);
  });
});
describe("registration state", () => {
  const config = {
    status: "open",
    regOpenAt: new Date("2026-11-01T00:00:00Z"),
    regCloseAt: new Date("2026-11-30T00:00:00Z"),
    capacity: 10,
    confirmedCount: 0,
  };
  it("handles opening, closing and capacity boundaries", () => {
    expect(registrationState(config, new Date("2026-10-31T23:59:59Z"))).toBe("upcoming");
    expect(registrationState(config, new Date("2026-11-01T00:00:00Z"))).toBe("open");
    expect(registrationState(config, new Date("2026-11-29T00:00:00Z"))).toBe("closing_soon");
    expect(registrationState(config, new Date("2026-11-30T00:00:00Z"))).toBe("closed");
    expect(
      registrationState({ ...config, confirmedCount: 10 }, new Date("2026-11-20T00:00:00Z")),
    ).toBe("full");
    expect(
      registrationState(
        { ...config, confirmedCount: 9, heldCount: 1 },
        new Date("2026-11-20T00:00:00Z"),
      ),
    ).toBe("full");
  });
});
