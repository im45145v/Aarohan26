import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/messaging", () => ({ publishRealtime: vi.fn() }));
vi.mock("@/server/score-realtime", () => ({ publishScoreUpdate: vi.fn() }));
vi.mock("@/server/staff-route", () => ({
  sameOrigin: (request: Request) => !request.headers.get("origin") || request.headers.get("origin") === new URL(request.url).origin,
  badOrigin: () => Response.json({ error: "Invalid request origin." }, { status: 403 }),
}));

import { currentUser } from "@/server/current-user";
import { POST as updateScore } from "./route";
import { POST as generate } from "./generate/route";
import { POST as issueCertificates } from "../certificates/route";
import { POST as saveResults } from "../results/route";
import { POST as schedule } from "./schedule/route";

const eventId = "111111111111111111111111";
const otherEvent = "222222222222222222222222";
const endpoint = "https://app.example/api/staff/fixtures";
const body = { eventId, round: 1, matchNo: 1, status: "live", scores: [1, 0] };
const request = (value: unknown, origin?: string) => new Request(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
  body: JSON.stringify(value),
});

describe("staff fixture and certificate routes", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    ["participant", [{ role: "participant" as const }]],
    ["volunteer", [{ role: "volunteer" as const, eventIds: [eventId] }]],
    ["college POC", [{ role: "college_poc" as const, collegeId: "333333333333333333333333" }]],
    ["other event manager", [{ role: "event_manager" as const, eventIds: [otherEvent] }]],
  ])("rejects score updates from a %s", async (_label, roles) => {
    vi.mocked(currentUser).mockResolvedValue({ id: "444444444444444444444444", roles });
    expect((await updateScore(request(body))).status).toBe(403);
    expect((await generate(request({ eventId, format: "elimination", seedIds: [eventId, otherEvent] }))).status).toBe(403);
    expect((await issueCertificates(request({ eventId }))).status).toBe(403);
    expect((await saveResults(request({ eventId, placings: [{ rank: 1, teamId: eventId, collegeId: otherEvent }] }))).status).toBe(403);
    expect((await schedule(request({ eventId, fixtureId: otherEvent, status: "postponed" }))).status).toBe(403);
  });

  it("rejects duplicated entrants and too many shared bronzes", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: eventId, roles: [{ role: "admin" }] });
    const first = { rank: 3, teamId: eventId, collegeId: otherEvent };
    expect((await saveResults(request({ eventId, placings: [first, first] }))).status).toBe(400);
    expect((await saveResults(request({ eventId, placings: [
      first,
      { ...first, teamId: otherEvent },
      { ...first, teamId: "333333333333333333333333" },
    ] }))).status).toBe(400);
    expect((await saveResults(request({ eventId, placings: [first] }, "https://evil.example"))).status).toBe(403);
  });

  it("fails closed for authorized certificate requests", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: eventId, roles: [{ role: "admin" }] });
    expect((await issueCertificates(request({ eventId }))).status).toBe(503);
  });

  it("rejects cross-origin writes and malformed scores", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: eventId, roles: [{ role: "admin" }] });
    expect((await updateScore(request(body, "https://evil.example"))).status).toBe(403);
    expect((await updateScore(request({ ...body, status: "completed" }))).status).toBe(400);
    expect((await updateScore(request({ ...body, scores: [-1, 0] }))).status).toBe(400);
    expect((await schedule(request({ eventId, fixtureId: otherEvent, status: "scheduled", start: "2026-12-01T10:00", venueId: eventId }))).status).toBe(400);
  });
});
