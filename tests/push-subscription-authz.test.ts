import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/models/PushSubscription", () => ({
  PushSubscription: { updateOne: vi.fn(), deleteOne: vi.fn() },
}));

import { POST, DELETE } from "@/app/api/push/subscriptions/route";
import { PushSubscription } from "@/models/PushSubscription";
import { currentUser } from "@/server/current-user";

const endpoint = "https://fcm.googleapis.com/push/example";
const body = {
  endpoint,
  keys: { p256dh: "a".repeat(32), auth: "b".repeat(16) },
  announcementsEnabled: true,
  remindersEnabled: false,
};
const request = (method: string) => new Request("https://app.example/api/push/subscriptions", {
  method, headers: { origin: "https://app.example" }, body: JSON.stringify(body),
});

describe("push subscription ownership", () => {
  beforeEach(() => vi.resetAllMocks());

  it("keeps an endpoint owned by A immutable when B subscribes or deletes", async () => {
    let owner: string | undefined;
    const updateOne = PushSubscription.updateOne as unknown as (filter: { userId: string }, update: {
      $setOnInsert: { userId: string };
    }) => Promise<unknown>;
    vi.mocked(updateOne).mockImplementation(async (filter, update) => {
      if (owner && owner !== filter.userId) throw Object.assign(new Error("duplicate"), { code: 11000 });
      owner ??= update.$setOnInsert.userId;
      return {} as never;
    });
    vi.mocked(currentUser).mockResolvedValue({ id: "A", roles: [] });
    expect((await POST(request("POST"))).status).toBe(200);
    expect((await POST(request("POST"))).status).toBe(200);
    vi.mocked(currentUser).mockResolvedValue({ id: "B", roles: [] });
    expect((await POST(request("POST"))).status).toBe(409);
    expect(owner).toBe("A");
    expect((await DELETE(request("DELETE"))).status).toBe(200);
    expect(PushSubscription.deleteOne).toHaveBeenCalledWith({ userId: "B", endpoint });
  });

  it("does not turn unrelated database failures into ownership conflicts", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: "A", roles: [] });
    vi.mocked(PushSubscription.updateOne).mockRejectedValue(new Error("database unavailable"));
    await expect(POST(request("POST"))).rejects.toThrow("database unavailable");
  });
});
