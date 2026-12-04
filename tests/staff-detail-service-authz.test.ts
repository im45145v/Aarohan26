import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AuthzUser } from "@/lib/authz";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Order } from "@/models/Order";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { getStaffRegistration, getStaffTeam } from "@/server/staff";

const id = "111111111111111111111111";
const eventId = "222222222222222222222222";
const collegeA = "aaaaaaaaaaaaaaaaaaaaaaaa";
const collegeB = "bbbbbbbbbbbbbbbbbbbbbbbb";
const userId = "333333333333333333333333";
const orderId = "444444444444444444444444";
const paidAt = new Date("2026-01-01T00:00:00Z");
const mixed: AuthzUser = {
  id: "staff",
  roles: [
    { role: "event_manager", eventIds: [eventId] },
    { role: "college_poc", collegeId: collegeA },
  ],
};

function setup(collegeId: string) {
  const registration = { _id: id, eventId, collegeId, userId, orderId, status: "confirmed", paidAt };
  const team = {
    _id: id, eventId, collegeId, captainId: userId, name: "Team",
    members: [{ userId, status: "joined" }],
  };
  const selected = (value: unknown) => ({ select: () => ({ lean: async () => value }) });
  vi.spyOn(Registration, "findById").mockReturnValue({ lean: async () => registration } as never);
  vi.spyOn(Registration, "find").mockReturnValue(selected([registration]) as never);
  vi.spyOn(Team, "findById").mockReturnValue({ lean: async () => team } as never);
  vi.spyOn(Team, "find").mockReturnValue(selected([]) as never);
  vi.spyOn(Event, "find").mockReturnValue(selected([{ _id: eventId, title: "Event" }]) as never);
  vi.spyOn(Event, "findById").mockReturnValue(selected({ _id: eventId, title: "Event" }) as never);
  vi.spyOn(College, "find").mockReturnValue(selected([{ _id: collegeId, name: "College" }]) as never);
  vi.spyOn(College, "findById").mockReturnValue(selected({ _id: collegeId, name: "College" }) as never);
  vi.spyOn(User, "find").mockReturnValue(selected([{ _id: userId, name: "Participant" }]) as never);
  return vi.spyOn(Order, "find").mockReturnValue(selected([{ _id: orderId, status: "paid" }]) as never);
}

describe("staff detail service payment scope", () => {
  afterEach(() => vi.restoreAllMocks());

  it("allows the mixed-role manager to read college B details without its payment data", async () => {
    const orders = setup(collegeB);
    const registration = await getStaffRegistration(mixed, id);
    const team = await getStaffTeam(mixed, id);
    expect(registration.user?.name).toBe("Participant");
    expect(registration.paymentStatus).toBeUndefined();
    expect(registration.paidAt).toBeNull();
    expect(team.members[0].name).toBe("Participant");
    expect(team.members[0].paymentStatus).toBeUndefined();
    expect(orders).not.toHaveBeenCalled();
  });

  it.each([
    ["mixed POC for A", mixed, collegeA],
    ["admin for B", { id: "admin", roles: [{ role: "admin" }] } satisfies AuthzUser, collegeB],
  ])("preserves payment details for %s", async (_label, actor, collegeId) => {
    const orders = setup(collegeId);
    const registration = await getStaffRegistration(actor, id);
    const team = await getStaffTeam(actor, id);
    expect(registration.paymentStatus).toBe("paid");
    expect(registration.paidAt).toEqual(paidAt);
    expect(team.members[0].paymentStatus).toBe("paid");
    expect(orders).toHaveBeenCalledTimes(2);
  });

  it("still denies a POC without the event grant access to college B", async () => {
    setup(collegeB);
    const poc: AuthzUser = { id: "poc", roles: [{ role: "college_poc", collegeId: collegeA }] };
    await expect(getStaffRegistration(poc, id)).rejects.toMatchObject({ status: 403 });
    await expect(getStaffTeam(poc, id)).rejects.toMatchObject({ status: 403 });
  });
});
