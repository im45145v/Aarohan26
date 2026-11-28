export type FilterableFixture = {
  eventId: string;
  status: string;
  sides?: { collegeId?: string; teamId?: string }[];
  slot?: { start?: string; venueId?: string };
};

export function fixtureDay(start: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(start));
  const part = (type: string) => parts.find((value) => value.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function matchesFixtureFilters(fixture: FilterableFixture, filters: {
  eventId: string; day: string; sportId: string; venueId: string;
  mine: "" | "college" | "teams";
  collegeIds: string[]; teamIds: string[];
}, eventSports: Record<string, string>) {
  if (filters.eventId && fixture.eventId !== filters.eventId) return false;
  if (filters.day && (!fixture.slot?.start || fixtureDay(fixture.slot.start) !== filters.day)) return false;
  if (filters.sportId && eventSports[fixture.eventId] !== filters.sportId) return false;
  if (filters.venueId && fixture.slot?.venueId !== filters.venueId) return false;
  if (filters.mine === "college" && !fixture.sides?.some((side) => side.collegeId && filters.collegeIds.includes(side.collegeId))) return false;
  if (filters.mine === "teams" && !fixture.sides?.some((side) => side.teamId && filters.teamIds.includes(side.teamId))) return false;
  return true;
}
