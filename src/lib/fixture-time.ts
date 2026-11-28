export function fixtureTimeInput(utc: string): string {
  if (!utc) return "";
  return new Date(new Date(utc).getTime() + 330 * 60_000).toISOString().slice(0, -1);
}

export function fixtureTimeWithOffset(local: string): string {
  return `${local.length === 16 ? `${local}:00` : local}+05:30`;
}
