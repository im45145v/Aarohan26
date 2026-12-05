import Link from "next/link";
import { CalendarClock, MapPin, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { formatEventDate, formatEventTime, nextDate, startOfZonedDay } from "@/lib/time";
import type { CatalogEvent, CatalogSport, CatalogVenue, EventFilters } from "@/server/events";
import { Filters } from "./filters";

const rails: Record<string, string> = {
  "cat-1": "bg-cat-1",
  "cat-2": "bg-cat-2",
  "cat-3": "bg-cat-3",
  "cat-4": "bg-cat-4",
  "cat-5": "bg-cat-5",
  "cat-6": "bg-cat-6",
  "cat-7": "bg-cat-7",
  "cat-8": "bg-cat-8",
  "cat-9": "bg-cat-9",
};
export const stateLabels = {
  upcoming: "Registration opens soon",
  open: "Registration open",
  closing_soon: "Closing soon",
  closed: "Registration closed",
  full: "Full",
};
function url(filters: EventFilters, mode: string, mockNow?: string, pathname = "/events") {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (mode === "sport") params.set("mode", mode);
  if (mockNow) params.set("mockNow", mockNow);
  const suffix = params.toString();
  return pathname + (suffix ? `?${suffix}` : "");
}
export function EventTile({
  event,
  href,
  selected,
  timeZone,
}: {
  event: CatalogEvent;
  href: string;
  selected?: boolean;
  timeZone: string;
}) {
  const slot = event.slots[0];
  const rail =
    rails[event.sport.colorKey] ||
    rails[`cat-${([...event.sport.slug].reduce((n, c) => n + c.charCodeAt(0), 0) % 9) + 1}`];
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className={`group rounded-card bg-surface flex overflow-hidden border ${selected ? "active-ribbon border-hairline" : "border-hairline hover:border-accent"}`}
    >
      <span aria-hidden="true" className={`w-2 shrink-0 lg:w-4 ${rail}`} />
      <span className="min-w-0 flex-1 p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="text-fg-strong line-clamp-2 font-bold">{event.title}</span>
          {event.featured && (
            <span className="rounded-tag bg-featured text-ink px-2 py-1 text-[10px] font-semibold uppercase">
              Featured
            </span>
          )}
        </span>
        {slot && (
          <span className="text-muted mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-3.5" />
              {formatEventDate(slot.start, timeZone)}, {formatEventTime(slot.start, timeZone)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" />
              {slot.venue.name}
            </span>
          </span>
        )}
        {!slot && <span className="text-muted mt-2 block text-xs">Schedule: To be announced</span>}
        <span className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-tag text-ink px-2 py-1 font-semibold uppercase ${rail}`}>
            {event.category}
          </span>
          <span className="rounded-tag bg-panel px-2 py-1 font-semibold uppercase">
            {event.participation}
          </span>
          <span className="rounded-tag bg-tint px-2 py-1 font-semibold">{event.feeLabel}</span>
          <span className="text-muted">{stateLabels[event.registrationState]}</span>
          {event.remaining !== undefined &&
            event.capacity !== undefined &&
            event.remaining > 0 &&
            event.remaining / event.capacity < 0.2 && (
            <span className="text-offline">
              {event.remaining} {event.participation === "team" ? "team places" : "places"} left
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
export function Catalog({
  events,
  sports,
  venues,
  filters,
  mode,
  mockNow,
  fest,
  selected,
}: {
  events: CatalogEvent[];
  sports: CatalogSport[];
  venues: CatalogVenue[];
  filters: EventFilters;
  mode: string;
  mockNow?: string;
  fest: { startDate: string; timeZone: string };
  selected?: string;
}) {
  const days = [fest.startDate, nextDate(fest.startDate), nextDate(nextDate(fest.startDate))];
  const applied = Object.entries(filters).filter(([, value]) => value);
  const groups =
    mode === "sport"
      ? sports
          .map((sport) => ({
            name: sport.name,
            events: events.filter((event) => event.sport.id === sport.id),
          }))
          .filter((group) => group.events.length)
      : [{ name: "", events }];
  return (
    <section aria-label="Events catalog" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Explore events</h2>
          <p className="text-muted text-sm">Find your sport and get ready to play.</p>
        </div>
        <Filters filters={filters} sports={sports} venues={venues} mode={mode} mockNow={mockNow} />
      </div>
      <nav aria-label="Event day" className="rounded-card bg-tint flex overflow-x-auto">
        {[
          { value: "", label: "All days" },
          ...days.map((day, index) => ({
            value: day,
            label: `Day ${index + 1} · ${formatEventDate(startOfZonedDay(day, fest.timeZone), fest.timeZone)}`,
          })),
        ].map(({ value, label }) => (
          <Link
            key={value}
            href={url({ ...filters, day: value || undefined }, mode, mockNow)}
            aria-current={(filters.day || "") === value ? "page" : undefined}
            className={`min-h-11 shrink-0 border-b-2 px-4 py-3 text-xs ${(filters.day || "") === value ? "active-ribbon text-fg-strong border-transparent font-bold" : "text-fg border-transparent"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <nav aria-label="Group events" className="rounded-card bg-tint flex p-1">
        {[
          ["all", "All sports"],
          ["sport", "By sport"],
        ].map(([value, label]) => (
          <Link
            key={value}
            href={url(filters, value, mockNow)}
            aria-current={mode === value ? "page" : undefined}
            className={`rounded-tag flex min-h-11 flex-1 items-center justify-center px-2 text-sm ${mode === value ? "active-ribbon bg-surface text-fg-strong shadow-float font-bold" : "text-fg"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {applied.length > 0 && (
        <div className="rounded-card bg-tint flex flex-wrap items-center gap-2 p-3 text-xs">
          <span className="font-bold">Filters applied:</span>
          {applied.map(([key, value]) => (
            <span className="rounded-tag bg-surface px-2 py-1" key={key}>
              {key}: {value}
            </span>
          ))}
          <Link
            href="/events"
            className="text-accent ml-auto min-h-11 content-center font-bold underline"
          >
            Reset filters
          </Link>
        </div>
      )}
      {events.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No events found"
          description="Try changing your filters to see more events."
        >
          <Button asChild size="sm" variant="secondary">
            <Link href="/events">Reset filters</Link>
          </Button>
        </EmptyState>
      ) : (
        groups.map((group) => (
          <div key={group.name} className="space-y-3">
            {group.name && <h3 className="text-base font-bold">{group.name}</h3>}
            {group.events.map((event) => (
              <EventTile
                key={event.id}
                event={event}
                selected={selected === event.slug}
                timeZone={fest.timeZone}
                href={url(filters, mode, mockNow, `/events/${event.slug}`)}
              />
            ))}
          </div>
        ))
      )}
    </section>
  );
}
