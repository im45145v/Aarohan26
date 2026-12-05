import "server-only";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { getServerEnv } from "@/lib/env";
import { Event } from "@/models/Event";
import { publishRealtime } from "@/server/messaging";

export async function publishScoreUpdate(eventId: string): Promise<void> {
  const visible = await Event.exists({
    _id: eventId,
    status: { $in: ["open", "closed"] },
    ...demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO),
  });
  if (!visible) return;
  await Promise.all([
    publishRealtime("scores:live", "score.update", {}),
    publishRealtime(`scores:event:${eventId}`, "score.update", {}),
  ]);
}