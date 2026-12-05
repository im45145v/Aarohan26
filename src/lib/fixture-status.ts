export type FixtureStatus = "scheduled" | "live" | "completed" | "postponed" | "cancelled";

const transitions: Record<FixtureStatus, FixtureStatus[]> = {
  scheduled: ["live", "postponed", "cancelled"],
  live: ["live", "completed", "postponed", "cancelled"],
  completed: [],
  postponed: ["scheduled", "cancelled"],
  cancelled: [],
};

export function canTransitionFixtureStatus(from: FixtureStatus, to: FixtureStatus): boolean {
  return from === to
    ? from === "scheduled" || from === "live" || from === "postponed" || from === "cancelled"
    : transitions[from].includes(to);
}