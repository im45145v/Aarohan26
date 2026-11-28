/**
 * Time helpers. Times are stored in UTC and always shown in the EVENT's time zone,
 * never the viewer's. Pass the fest time zone (FEST_TIMEZONE) from the server.
 */
export const DEFAULT_EVENT_TIME_ZONE = "Asia/Kolkata";

const DAY_MS = 86_400_000;

/** Offset (ms) of `timeZone` from UTC at the given instant. */
export function getZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The UTC instant at which `YYYY-MM-DD 00:00` happens in `timeZone`. */
export function startOfZonedDay(date: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let result = guess - getZoneOffsetMs(new Date(guess), timeZone);
  // Re-check once so a DST change between the guess and the result is handled.
  result = guess - getZoneOffsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** `YYYY-MM-DD` of the day after `date` (calendar arithmetic, no zone involved). */
export function nextDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + DAY_MS).toISOString().slice(0, 10);
}

export function formatEventTime(
  date: Date | string | number,
  timeZone: string = DEFAULT_EVENT_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(date));
}

export function formatEventDate(
  date: Date | string | number,
  timeZone: string = DEFAULT_EVENT_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(date));
}

export function formatEventDateTime(
  date: Date | string | number,
  timeZone: string = DEFAULT_EVENT_TIME_ZONE,
): string {
  return `${formatEventDate(date, timeZone)}, ${formatEventTime(date, timeZone)}`;
}
