"use server";
import { z } from "zod";
import { currentUser } from "@/server/current-user";
import { Event } from "@/models/Event";
import { User } from "@/models/User";
import { idSchema } from "@/lib/registration-rules";
import { getServerEnv } from "@/lib/env";
import { demoVisibilityFilter } from "@/lib/demo-data";

type SelectionItem = { id: string; slug: string; title: string };
export async function syncSelection(operation: unknown): Promise<SelectionItem[] | null> {
  const parsed = z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("merge"), ids: z.array(idSchema).max(100) }),
      z.object({ kind: z.literal("add"), ids: z.array(idSchema).min(1).max(1) }),
      z.object({ kind: z.literal("remove"), ids: z.array(idSchema).min(1).max(1) }),
    ])
    .parse(operation);
  const user = await currentUser();
  if (!user) return null;
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const valid = await Event.find({
    _id: { $in: parsed.ids },
    status: { $in: ["open", "closed"] },
    ...demoFilter,
  })
    .select("_id")
    .lean<{ _id: { toString(): string } }[]>();
  const ids = valid.map((event) => event._id);
  const update =
    parsed.kind === "remove"
      ? { $pull: { selectedEventIds: { $in: ids } } }
      : { $addToSet: { selectedEventIds: { $each: ids } } };
  const record = await User.findOneAndUpdate(
    { _id: user.id, deletedAt: { $exists: false } },
    update,
    { new: true },
  )
    .select("selectedEventIds")
    .lean<{ selectedEventIds: { toString(): string }[] }>();
  if (!record) return null;
  const events = await Event.find({
    _id: { $in: record.selectedEventIds },
    status: { $in: ["open", "closed"] },
    ...demoFilter,
  })
    .select("slug title")
    .lean<{ _id: { toString(): string }; slug: string; title: string }[]>();
  return events.map((event) => ({ id: String(event._id), slug: event.slug, title: event.title }));
}
