export type RegistrationState = "upcoming" | "open" | "closing_soon" | "closed" | "full";
export function registrationState(
  event: {
    status: string;
    regOpenAt?: Date;
    regCloseAt?: Date;
    capacity?: number;
    confirmedCount: number;
    heldCount?: number;
  },
  now: Date,
): RegistrationState {
  if (
    event.status !== "open" ||
    !event.regOpenAt ||
    !event.regCloseAt ||
    event.capacity === undefined ||
    now >= event.regCloseAt
  )
    return "closed";
  if (event.confirmedCount + (event.heldCount ?? 0) >= event.capacity) return "full";
  if (now < event.regOpenAt) return "upcoming";
  return event.regCloseAt.getTime() - now.getTime() <= 24 * 60 * 60 * 1000
    ? "closing_soon"
    : "open";
}
