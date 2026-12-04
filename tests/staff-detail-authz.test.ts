import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/staff", () => ({
  StaffError: class StaffError extends Error {},
  getStaffRegistration: vi.fn(),
  getStaffTeam: vi.fn(),
}));
vi.mock("@/models/Team", () => ({ Team: { findById: vi.fn() } }));

import { GET as registration } from "@/app/api/staff/registrations/[id]/route";
import { GET as team } from "@/app/api/staff/teams/[id]/route";
import { Team } from "@/models/Team";
import { currentUser } from "@/server/current-user";
import { getStaffRegistration, getStaffTeam } from "@/server/staff";

const mixed = {
  id: "staff",
  roles: [
    { role: "event_manager" as const, eventIds: ["event"] },
    { role: "college_poc" as const, collegeId: "A" },
  ],
};
const request = new Request("https://example.test/api");
const context = { params: Promise.resolve({ id: "id" }) };

describe("staff detail payment visibility", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue(mixed);
  });

  it.each(["A", "B"])("scopes registration payment details to college %s", async (collegeId) => {
    vi.mocked(getStaffRegistration).mockResolvedValue({
      college: { id: collegeId, name: "College" }, paymentStatus: "paid", paidAt: new Date(),
    } as never);
    const body = await (await registration(request, context)).json();
    expect(body.paymentStatus).toBe(collegeId === "A" ? "paid" : undefined);
    expect(body.paidAt === null).toBe(collegeId === "B");
  });

  it.each(["A", "B"])("scopes team member payment details to college %s", async (collegeId) => {
    vi.mocked(getStaffTeam).mockResolvedValue({
      members: [{ name: "Member", paymentStatus: "paid" }],
    } as never);
    vi.mocked(Team.findById).mockReturnValue({
      select: () => ({ lean: async () => ({ collegeId }) }),
    } as never);
    const body = await (await team(request, context)).json();
    expect(body.members[0].name).toBe("Member");
    expect(body.members[0].paymentStatus).toBe(collegeId === "A" ? "paid" : undefined);
  });

  it("preserves admin access and denies payment visibility when the team no longer exists", async () => {
    vi.mocked(getStaffTeam).mockResolvedValue({ members: [{ paymentStatus: "paid" }] } as never);
    vi.mocked(Team.findById).mockReturnValue({ select: () => ({ lean: async () => null }) } as never);
    expect((await (await team(request, context)).json()).members[0].paymentStatus).toBeUndefined();
    vi.mocked(currentUser).mockResolvedValue({ id: "admin", roles: [{ role: "admin" }] });
    expect((await (await team(request, context)).json()).members[0].paymentStatus).toBe("paid");
  });
});
