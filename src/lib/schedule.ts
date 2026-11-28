import type { CatalogEvent } from "@/server/events";

export type LiveItems = { live: CatalogEvent[]; next: CatalogEvent[] };

export function liveAndNext(
  events: CatalogEvent[],
  now: Date,
  horizonMs = 2 * 60 * 60 * 1000,
): LiveItems {
  const live: CatalogEvent[] = [];
  const next: CatalogEvent[] = [];
  for (const event of events) {
    for (const slot of event.slots) {
      const start = new Date(slot.start).getTime();
      const end = new Date(slot.end).getTime();
      if (start <= now.getTime() && now.getTime() < end) {
        live.push(event);
        break;
      }
      if (start > now.getTime() && start <= now.getTime() + horizonMs) {
        next.push(event);
        break;
      }
    }
  }
  return {
    live: live.sort((a, b) => {
      const aStart = Math.min(...a.slots.map((slot) => new Date(slot.start).getTime()));
      const bStart = Math.min(...b.slots.map((slot) => new Date(slot.start).getTime()));
      return aStart - bStart;
    }),
    next: next.sort((a, b) => {
      const aStart = Math.min(...a.slots.map((slot) => new Date(slot.start).getTime()));
      const bStart = Math.min(...b.slots.map((slot) => new Date(slot.start).getTime()));
      return aStart - bStart;
    }),
  };
}

export function findClashes(
  registrations: { slots: { start: string; end: string }[] }[],
): { a: number; b: number }[] {
  const clashes: { a: number; b: number }[] = [];
  for (let a = 0; a < registrations.length; a++) {
    for (let b = a + 1; b < registrations.length; b++) {
      if (
        registrations[a].slots.some((left) =>
          registrations[b].slots.some(
            (right) =>
              new Date(left.start).getTime() < new Date(right.end).getTime() &&
              new Date(right.start).getTime() < new Date(left.end).getTime(),
          ),
        )
      )
        clashes.push({ a, b });
    }
  }
  return clashes;
}
