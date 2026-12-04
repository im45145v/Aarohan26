import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  eventFind: vi.fn(),
  userFindOneAndUpdate: vi.fn(),
}));

vi.mock("@/server/current-user", () => ({ currentUser: mocks.currentUser }));
vi.mock("@/models/Event", () => ({ Event: { find: mocks.eventFind } }));
vi.mock("@/models/User", () => ({ User: { findOneAndUpdate: mocks.userFindOneAndUpdate } }));

import { syncSelection } from "./actions";

function query<T>(result: T) {
  return {
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(result),
  };
}

describe("syncSelection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("FEST_START_DATE", "2026-12-25");
    vi.stubEnv("FEST_END_DATE", "2026-12-27");
    vi.stubEnv("NEXT_PUBLIC_DEMO", "false");
    vi.stubEnv("ALLOW_MOCK_NOW", "false");

    const id = "507f1f77bcf86cd799439011";
    mocks.currentUser.mockResolvedValue({ id: "user-id" });
    mocks.eventFind
      .mockReturnValueOnce(query([{ _id: { toString: () => id } }]))
      .mockReturnValueOnce(
        query([{ _id: { toString: () => id }, slug: "cricket-men", title: "Cricket Men" }]),
      );
    mocks.userFindOneAndUpdate.mockReturnValue(
      query({ selectedEventIds: [{ toString: () => id }] }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("filters demo events from both selection validation and returned items", async () => {
    const id = "507f1f77bcf86cd799439011";
    const result = await syncSelection({ kind: "merge", ids: [id] });
    const expectedFilter = { isDemo: { $ne: true } };

    expect(result).toEqual([{ id, slug: "cricket-men", title: "Cricket Men" }]);
    expect(mocks.eventFind).toHaveBeenNthCalledWith(1, {
      _id: { $in: [id] },
      status: { $in: ["open", "closed"] },
      ...expectedFilter,
    });
    expect(mocks.eventFind).toHaveBeenNthCalledWith(2, {
      _id: { $in: [{ toString: expect.any(Function) }] },
      status: { $in: ["open", "closed"] },
      ...expectedFilter,
    });
  });
});
