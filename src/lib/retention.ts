import { nextDate, startOfZonedDay } from "@/lib/time";

function addCalendarDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function getRetentionEligibleAt(
  endDate: Date,
  timeZone: string,
  daysAfterFest: number,
): Date {
  if (!Number.isFinite(endDate.getTime())) throw new Error("A valid fest end date is required.");
  if (!Number.isInteger(daysAfterFest) || daysAfterFest < 0 || daysAfterFest > 3650) {
    throw new Error("Retention days must be an integer from 0 to 3650.");
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(endDate);
  const part = (type: string) => parts.find((value) => value.type === type)?.value;
  const localEndDate = `${part("year")}-${part("month")}-${part("day")}`;
  const firstRetentionDay = nextDate(localEndDate);
  return startOfZonedDay(addCalendarDays(firstRetentionDay, daysAfterFest), timeZone);
}
