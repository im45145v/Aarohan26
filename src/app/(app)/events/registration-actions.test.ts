import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/registration", () => ({
  createTeam: vi.fn(),
  declineInvitation: vi.fn(),
  disbandTeam: vi.fn(),
  inviteMember: vi.fn(),
  joinTeam: vi.fn(),
  leaveTeam: vi.fn(),
  registerSolo: vi.fn(),
  submitTeam: vi.fn(),
  RegistrationError: class RegistrationError extends Error {},
}));

import { consumeRateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/server/current-user";
import { createTeam, joinTeam, registerSolo } from "@/server/registration";
import { submitTeam } from "@/server/registration";
import {
  beginRegistration,
  previewSelection,
  saveMissingDetails,
} from "./registration-actions";
import { manageTeam } from "../me/team-actions";

const user = { id: "111111111111111111111111", roles: [] };
const eventId = "222222222222222222222222";

describe("registration action rate limit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue(user);
    vi.mocked(consumeRateLimit).mockResolvedValue(false);
  });

  it.each([
    ["registration", () => beginRegistration({ kind: "solo", eventId })],
    ["selection preview", () => previewSelection([eventId])],
    ["missing profile details", () => saveMissingDetails(eventId, { fields: {} })],
  ])("rejects throttled %s before database work", async (_label, action) => {
    await expect(action()).resolves.toEqual({
      message: "Too many registration attempts. Try again shortly.",
    });
    expect(consumeRateLimit).toHaveBeenCalledWith("registration-actions:111111111111111111111111", 30, 60_000);
    expect(registerSolo).not.toHaveBeenCalled();
    expect(createTeam).not.toHaveBeenCalled();
    expect(joinTeam).not.toHaveBeenCalled();
  });

  it("rejects throttled team changes before calling the registration service", async () => {
    await expect(manageTeam({ kind: "submit", teamId: eventId })).resolves.toEqual({
      message: "Too many team changes. Try again shortly.",
    });
    expect(consumeRateLimit).toHaveBeenCalledWith("team-actions:111111111111111111111111", 30, 60_000);
    expect(submitTeam).not.toHaveBeenCalled();
  });
});