"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Search, Star, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { CatalogEvent, CatalogSport, CatalogVenue } from "@/server/events";
import { offlineDb, type LocalStar } from "@/lib/offline-db";
import { liveAndNext } from "@/lib/schedule";
import { fixtureDay } from "@/lib/fixture-filter";
import {
  catalogCacheVersion,
  catalogNeedsUpdate,
  isCurrentCatalogCacheVersion,
} from "@/lib/catalog-cache";
import { getNow } from "@/lib/clock";
import { formatEventDate, formatEventTime, nextDate, startOfZonedDay } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { EventTile } from "./catalog";

type Bundle = {
  events: CatalogEvent[];
  sports: CatalogSport[];
  venues: CatalogVenue[];
  festSettings: { name: string; timezone: string; startDate: string; endDate: string };
};

const viewValues = ["list", "timeline", "sport", "venue", "live"] as const;
type View = (typeof viewValues)[number];

export function ScheduleExplorer({
  initial,
  initialView,
  initialDay,
  allowMockNow,
}: {
  initial: Bundle;
  initialView: View;
  initialDay: string;
  allowMockNow: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [bundle, setBundle] = useState(initial);
  const [stars, setStars] = useState<LocalStar[]>([]);
  const [mineIds, setMineIds] = useState<string[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState<1 | 2>(1);
  const view = viewValues.includes(params.get("view") as View)
    ? (params.get("view") as View)
    : initialView;

  useEffect(() => {
    let active = true;
    async function load() {
      if (offlineDb) {
        const [local, localVersion] = await Promise.all([
          offlineDb.catalog.get("bundle"),
          offlineDb.meta.get("catalog-version"),
        ]);
        const currentCache = isCurrentCatalogCacheVersion(localVersion?.value);
        if (local?.value && currentCache) {
          if (active) setBundle(local.value as Bundle);
        } else if (local?.value) {
          await offlineDb.catalog.delete("bundle");
        }
        if (!isCurrentCatalogCacheVersion(localVersion?.value)) {
          await offlineDb.meta.delete("catalog-version");
        }
        setStars(await offlineDb.stars.filter((star) => star.following).toArray());
      }
      if (!navigator.onLine) return;
      try {
        const versionResponse = await fetch("/api/catalog/version", { cache: "no-store" });
        if (!versionResponse.ok) return;
        const { version: serverVersion } = (await versionResponse.json()) as { version: string };
        const version = catalogCacheVersion(serverVersion);
        const [localVersion, localBundle] = offlineDb
          ? await Promise.all([
              offlineDb.meta.get("catalog-version"),
              offlineDb.catalog.get("bundle"),
            ])
          : ([undefined, undefined] as const);
        if (offlineDb && localBundle?.value && !catalogNeedsUpdate(localVersion?.value, version))
          return;
        const response = await fetch("/api/catalog", { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as Bundle;
        if (!active) return;
        setBundle(next);
        if (offlineDb) {
          await offlineDb.catalog.put({
            key: "bundle",
            value: next,
            updatedAt: Date.now(),
          });
          await offlineDb.meta.put({
            key: "catalog-version",
            value: version,
            updatedAt: Date.now(),
          });
        }
      } catch {
        // The cached IndexedDB bundle remains usable offline.
      }
    }
    void load();
    void fetch("/api/me/registrations")
      .then((response) => (response.ok ? response.json() : { eventIds: [] }))
      .then((data: { eventIds?: string[] }) => active && setMineIds(data.eventIds || []))
      .catch(() => undefined);
    void fetch("/api/stars")
      .then(async (response) => {
        if (!response.ok) return { stars: [] };
        if (offlineDb) {
          const local = await offlineDb.stars.filter((star) => star.following).toArray();
          await Promise.all(
            local.map((star) =>
              fetch("/api/stars", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  targetType: star.targetType,
                  targetId: star.targetId,
                  following: true,
                }),
              }).catch(() => undefined),
            ),
          );
        }
        const merged = await fetch("/api/stars", { cache: "no-store" });
        return merged.ok ? merged.json() : { stars: [] };
      })
      .then(async (data: { stars?: { targetType: "event" | "sport"; targetId: string }[] }) => {
        if (!active || !offlineDb || !data.stars) return;
        await offlineDb.stars.clear();
        await offlineDb.stars.bulkPut(
          data.stars.map((star) => ({
            key: `${star.targetType}:${star.targetId}`,
            targetType: star.targetType,
            targetId: star.targetId,
            following: true,
            updatedAt: Date.now(),
          })),
        );
        setStars(await offlineDb.stars.toArray());
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/events${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  async function toggleStar(event: CatalogEvent) {
    const key = `event:${event.id}`;
    const existing = stars.find((star) => star.key === key);
    const following = !existing?.following;
    const next: LocalStar = {
      key,
      targetType: "event",
      targetId: event.id,
      following,
      updatedAt: Date.now(),
    };
    window.dispatchEvent(new Event("aarohan26-stars"));
    setStars((current) => {
      const remaining = current.filter((star) => star.key !== key);
      return following ? [...remaining, next] : remaining;
    });
    if (offlineDb) await offlineDb.stars.put(next);
    if (navigator.onLine) {
      try {
        await fetch("/api/stars", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ targetType: "event", targetId: event.id, following }),
        });
      } catch {
        toast("Follow is saved locally. Connect to sync.");
      }
    } else {
      toast("Following saved offline.");
    }
  }

  const sports = bundle.sports;
  const venues = bundle.venues;
  const sportParam = params.get("sport");
  const venueParam = params.get("venue");
  const dayParam = params.get("day") || initialDay;
  const categoryParam = params.get("category");
  const participationParam = params.get("participation");
  const priceParam = params.get("price");
  const openOnly = params.get("open") === "1";
  const mine = params.get("mine") === "1";
  const following = params.get("following") === "1";
  const search = (params.get("q") || "").trim().toLowerCase();
  const searchParamsText = params.toString();
  const now = useMemo(
    () =>
      getNow({
        allowMockNow,
        search: searchParamsText ? `?${searchParamsText}` : "",
        storage: null,
      }),
    [allowMockNow, searchParamsText],
  );
  const [filtersOpen, setFiltersOpen] = useState(params.get("filter") === "1");

  const filtered = useMemo(() => {
    return bundle.events.filter((event) => {
      if (sportParam && event.sport.slug !== sportParam) return false;
      if (venueParam && !event.slots.some((slot) => slot.venue.slug === venueParam)) return false;
      if (dayParam && !event.slots.some((slot) => fixtureDay(slot.start) === dayParam))
        return false;
      if (categoryParam && event.category !== categoryParam) return false;
      if (participationParam && event.participation !== participationParam) return false;
      if (priceParam === "free" && !event.feeLabel.toLowerCase().includes("free")) return false;
      if (priceParam === "paid" && event.feeLabel.toLowerCase().includes("free")) return false;
      if (
        openOnly &&
        event.registrationState !== "open" &&
        event.registrationState !== "closing_soon"
      )
        return false;
      if (mine && !mineIds.includes(event.id)) return false;
      if (
        following &&
        !stars.some((star) => star.targetType === "event" && star.targetId === event.id)
      )
        return false;
      if (
        search &&
        !`${event.title} ${event.sport.name} ${event.slots.map((slot) => slot.venue.name).join(" ")}`
          .toLowerCase()
          .includes(search)
      )
        return false;
      return true;
    });
  }, [
    bundle.events,
    sportParam,
    venueParam,
    dayParam,
    categoryParam,
    participationParam,
    priceParam,
    openOnly,
    mine,
    following,
    mineIds,
    stars,
    search,
  ]);

  const live = liveAndNext(filtered, now);
  const completed = useMemo(
    () =>
      filtered.filter(
        (event) => event.slots.length > 0 && event.slots.every((slot) => new Date(slot.end) <= now),
      ),
    [filtered, now],
  );
  const activeOrUpcoming = useMemo(
    () => filtered.filter((event) => !completed.includes(event)),
    [filtered, completed],
  );

  const byTime = useMemo(() => {
    const map = new Map<string, CatalogEvent[]>();
    for (const event of activeOrUpcoming) {
      const slot = event.slots[0];
      if (!slot) continue;
      const key = formatEventTime(slot.start, bundle.festSettings.timezone);
      map.set(key, [...(map.get(key) || []), event]);
    }
    return [...map.entries()];
  }, [activeOrUpcoming, bundle.festSettings.timezone]);
  const timelineSlots = filtered.flatMap((event) =>
    event.slots
      .filter((slot) => !dayParam || fixtureDay(slot.start) === dayParam)
      .map((slot) => ({ event, slot })),
  );
  const slotStart = timelineSlots.length
    ? Math.floor(
        Math.min(...timelineSlots.map(({ slot }) => new Date(slot.start).getTime())) / 3_600_000,
      ) * 3_600_000
    : now.getTime();
  const slotEnd = timelineSlots.length
    ? Math.ceil(
        Math.max(...timelineSlots.map(({ slot }) => new Date(slot.end).getTime())) / 3_600_000,
      ) * 3_600_000
    : slotStart + 3_600_000;
  const timelineEnd = Math.max(slotEnd, slotStart + 3_600_000);
  const timelineHeight = Math.max(360, ((timelineEnd - slotStart) / 60_000) * 0.8 * timelineZoom);
  const nowInTimeline = now.getTime() >= slotStart && now.getTime() <= timelineEnd;
  const hasPublishedSchedule = bundle.events.some((event) => event.slots.length > 0);
  const dayOptions = [
    { value: "", label: "All days" },
    ...[
      bundle.festSettings.startDate,
      nextDate(bundle.festSettings.startDate),
      nextDate(nextDate(bundle.festSettings.startDate)),
    ].map((date, index) => ({
      value: date,
      label: `Day ${index + 1} · ${formatEventDate(startOfZonedDay(date, bundle.festSettings.timezone), bundle.festSettings.timezone)}`,
    })),
  ];

  return (
    <section className="space-y-4" aria-label="Schedule">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Explore events</h2>
        </div>
        <div className="flex gap-2">
          <label className="rounded-pill bg-surface flex min-h-11 items-center gap-2 border px-3">
            <Search className="size-4" />
            <span className="sr-only">Search events, sports or venues</span>
            <input
              aria-label="Search events, sports or venues"
              placeholder="Search events or sports"
              className="w-36 bg-transparent text-sm outline-none"
              defaultValue={params.get("q") || ""}
              onChange={(event) => setParam("q", event.target.value || null)}
            />
          </label>
          <Button
            variant="secondary"
            size="sm"
            className={mine ? "active-ribbon text-fg-strong" : ""}
            aria-pressed={mine}
            onClick={() => setParam("mine", mine ? null : "1")}
          >
            My plan
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={following ? "active-ribbon text-fg-strong" : ""}
            aria-pressed={following}
            onClick={() => setParam("following", following ? null : "1")}
          >
            <Star className="size-4" /> Following
          </Button>
        </div>
      </div>

      <div className="rounded-card bg-tint grid grid-cols-5 p-1">
        {viewValues.map((value) => (
          <button
            key={value}
            aria-pressed={view === value}
            className={`rounded-tag min-h-11 px-2 text-xs capitalize ${view === value ? "active-ribbon bg-surface text-fg-strong font-bold" : "text-fg"}`}
            onClick={() => setParam("view", value)}
          >
            {value}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        <select
          aria-label="Filter by sport"
          value={sportParam || ""}
          onChange={(event) => setParam("sport", event.target.value || null)}
          className="rounded-pill bg-surface min-h-11 border px-3 text-sm"
        >
          <option value="">All sports</option>
          {sports.map((sport) => (
            <option key={sport.id} value={sport.slug}>
              {sport.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by venue"
          value={venueParam || ""}
          onChange={(event) => setParam("venue", event.target.value || null)}
          className="rounded-pill bg-surface min-h-11 border px-3 text-sm"
        >
          <option value="">All venues</option>
          {venues.map((venue) => (
            <option key={venue.id} value={venue.slug}>
              {venue.name}
            </option>
          ))}
        </select>
        <button
          aria-expanded={filtersOpen}
          className={`rounded-pill bg-surface flex min-h-11 items-center gap-2 border px-3 text-sm ${filtersOpen ? "active-ribbon text-fg-strong" : ""}`}
          onClick={() => {
            const next = !filtersOpen;
            setFiltersOpen(next);
            setParam("filter", next ? "1" : null);
          }}
        >
          <SlidersHorizontal className="size-4" /> Filter
        </button>
      </div>
      {filtersOpen && (
        <div className="rounded-card bg-surface border-hairline grid gap-2 border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium">
            Category
            <select
              value={categoryParam || ""}
              onChange={(event) => setParam("category", event.target.value || null)}
              className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-2 text-sm"
            >
              <option value="">All categories</option>
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="mixed">Mixed</option>
            </select>
          </label>
          <label className="text-xs font-medium">
            Participation
            <select
              value={participationParam || ""}
              onChange={(event) => setParam("participation", event.target.value || null)}
              className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-2 text-sm"
            >
              <option value="">Solo and team</option>
              <option value="solo">Solo</option>
              <option value="team">Team</option>
            </select>
          </label>
          <label className="text-xs font-medium">
            Price
            <select
              value={priceParam || ""}
              onChange={(event) => setParam("price", event.target.value || null)}
              className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-2 text-sm"
            >
              <option value="">Any price</option>
              <option value="free">Free</option>
              <option value="paid">Paid</option>
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(event) => setParam("open", event.target.checked ? "1" : null)}
            />{" "}
            Open for registration
          </label>
        </div>
      )}

      <nav aria-label="Event day" className="rounded-card bg-tint flex overflow-x-auto">
        {dayOptions.map(({ value, label }) => (
          <button
            key={value || "all"}
            aria-pressed={dayParam === value || (!dayParam && !value)}
            className={`min-h-11 shrink-0 border-b-2 px-4 py-3 text-xs ${dayParam === value || (!dayParam && !value) ? "active-ribbon text-fg-strong border-transparent font-bold" : "text-fg border-transparent"}`}
            onClick={() => setParam("day", value || null)}
          >
            {value
              ? new Intl.DateTimeFormat("en-IN", {
                  timeZone: bundle.festSettings.timezone,
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                }).format(startOfZonedDay(value, bundle.festSettings.timezone))
              : label}
          </button>
        ))}
      </nav>

      {hasPublishedSchedule && view === "live" && (
        <div className="space-y-5">
          <section>
            <h3 className="font-bold">Live now</h3>
            {live.live.length ? (
              <div className="mt-3 space-y-3">
                {live.live.map((event) => (
                  <EventTile
                    key={event.id}
                    event={event}
                    href={`/events/${event.slug}`}
                    timeZone={bundle.festSettings.timezone}
                  />
                ))}
              </div>
            ) : (
              <p className="text-muted mt-2 text-sm">No events are live now.</p>
            )}
          </section>
          <section>
            <h3 className="font-bold">Up next</h3>
            {live.next.length ? (
              <div className="mt-3 space-y-3">
                {live.next.map((event) => (
                  <EventTile
                    key={event.id}
                    event={event}
                    href={`/events/${event.slug}`}
                    timeZone={bundle.festSettings.timezone}
                  />
                ))}
              </div>
            ) : (
              <p className="text-muted mt-2 text-sm">Nothing starts in the next two hours.</p>
            )}
          </section>
        </div>
      )}

      {hasPublishedSchedule && view === "list" && (
        <div className="space-y-4">
          {byTime.map(([time, events]) => (
            <section key={time}>
              <h3 className="text-muted text-sm font-bold">{time}</h3>
              <div className="mt-2 space-y-3">
                {events.map((event) => (
                  <div key={event.id} className="relative">
                    <EventTile
                      event={event}
                      href={`/events/${event.slug}`}
                      timeZone={bundle.festSettings.timezone}
                    />
                    <button
                      aria-label={
                        stars.some((star) => star.targetId === event.id) ? "Unfollow" : "Follow"
                      }
                      className="absolute top-3 right-3 min-h-11 min-w-11"
                      onClick={() => void toggleStar(event)}
                    >
                      <Star
                        className="ml-auto size-5"
                        fill={
                          stars.some((star) => star.targetId === event.id) ? "currentColor" : "none"
                        }
                      />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {completed.length > 0 && (
            <section className="rounded-card bg-surface border-hairline border p-3">
              <button
                type="button"
                className="text-accent min-h-11 font-bold"
                aria-expanded={showCompleted}
                onClick={() => setShowCompleted((value) => !value)}
              >
                {showCompleted ? "Hide" : "Show"} completed events ({completed.length})
              </button>
              {showCompleted && (
                <div className="mt-2 space-y-3">
                  {completed.map((event) => (
                    <EventTile
                      key={event.id}
                      event={event}
                      href={`/events/${event.slug}`}
                      timeZone={bundle.festSettings.timezone}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {hasPublishedSchedule && view === "timeline" && (
        <div className="overflow-x-auto">
          <div className="mb-3 flex justify-end gap-2">
            {[1, 2].map((zoom) => (
              <button
                key={zoom}
                type="button"
                aria-pressed={timelineZoom === zoom}
                onClick={() => setTimelineZoom(zoom as 1 | 2)}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${timelineZoom === zoom ? "active-ribbon bg-surface text-fg-strong" : "bg-surface border"}`}
              >
                {zoom}×
              </button>
            ))}
          </div>
          <div className="relative grid min-w-[760px] grid-cols-[64px_repeat(4,minmax(150px,1fr))]">
            <div className="relative border-r" style={{ height: timelineHeight }}>
              {Array.from(
                { length: Math.floor((timelineEnd - slotStart) / 3_600_000) + 1 },
                (_, index) => {
                  const at = new Date(slotStart + index * 3_600_000);
                  return (
                    <span
                      key={index}
                      className="text-muted absolute right-2 -translate-y-1/2 text-[10px]"
                      style={{ top: `${((index * 3_600_000) / (timelineEnd - slotStart)) * 100}%` }}
                    >
                      {formatEventTime(at.toISOString(), bundle.festSettings.timezone)}
                    </span>
                  );
                },
              )}
            </div>
            {venues.map((venue) => {
              const rows = timelineSlots.filter(({ slot }) => slot.venue.id === venue.id);
              return (
                <section
                  key={venue.id}
                  className="relative border-r"
                  style={{ height: timelineHeight }}
                >
                  <h3 className="bg-surface/90 sticky top-0 z-10 truncate border-b p-2 text-xs font-bold">
                    {venue.name}
                  </h3>
                  {Array.from(
                    { length: Math.floor((timelineEnd - slotStart) / 3_600_000) },
                    (_, index) => (
                      <div
                        key={index}
                        className="pointer-events-none absolute right-0 left-0 border-t border-dashed"
                        style={{
                          top: `${((index * 3_600_000) / (timelineEnd - slotStart)) * 100}%`,
                        }}
                      />
                    ),
                  )}
                  {rows.map(({ event, slot }) => {
                    const start = new Date(slot.start).getTime();
                    const end = new Date(slot.end).getTime();
                    const top = Math.max(
                      0,
                      ((start - slotStart) / (timelineEnd - slotStart)) * 100,
                    );
                    const height = Math.max(7, ((end - start) / (timelineEnd - slotStart)) * 100);
                    return (
                      <Link
                        key={`${event.id}:${slot.start}`}
                        href={`/events/${event.slug}`}
                        className="rounded-card text-ink absolute right-1 left-1 z-[1] overflow-hidden border p-2 text-xs font-semibold shadow-sm"
                        style={{
                          top: `${top}%`,
                          height: `${height}%`,
                          backgroundColor: `var(--${event.sport.colorKey}, var(--tint))`,
                        }}
                      >
                        <span className="block truncate">{event.title}</span>
                        <span className="block truncate text-[10px] font-medium">
                          {formatEventTime(slot.start, bundle.festSettings.timezone)}–
                          {formatEventTime(slot.end, bundle.festSettings.timezone)}
                        </span>
                      </Link>
                    );
                  })}
                </section>
              );
            })}
            {nowInTimeline && (
              <div
                id="timeline-now"
                className="border-live pointer-events-none absolute right-0 left-16 z-20 border-t-2"
                style={{
                  top: `${((now.getTime() - slotStart) / (timelineEnd - slotStart)) * 100}%`,
                }}
              >
                <span className="bg-live-fill absolute -top-3 left-0 rounded px-1 text-[10px] text-white">
                  NOW
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {hasPublishedSchedule && view === "sport" && (
        <div className="space-y-5">
          {sports.map((sport) => {
            const matches = filtered.filter((event) => event.sport.id === sport.id);
            if (!matches.length) return null;
            return (
              <section key={sport.id}>
                <h3 className="font-bold">
                  {sport.name} <span className="text-muted">({matches.length})</span>
                </h3>
                <div className="mt-2 space-y-3">
                  {matches.map((event) => (
                    <EventTile
                      key={event.id}
                      event={event}
                      href={`/events/${event.slug}`}
                      timeZone={bundle.festSettings.timezone}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {hasPublishedSchedule && view === "venue" && (
        <div className="space-y-5">
          {venues.map((venue) => {
            const matches = filtered.filter((event) =>
              event.slots.some((slot) => slot.venue.id === venue.id),
            );
            if (!matches.length) return null;
            return (
              <section key={venue.id}>
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">{venue.name}</h3>
                  <Link href={`/map?venue=${venue.slug}`} className="text-accent text-sm font-bold">
                    Show on map
                  </Link>
                </div>
                <div className="mt-2 space-y-3">
                  {matches.map((event) => (
                    <EventTile
                      key={event.id}
                      event={event}
                      href={`/events/${event.slug}`}
                      timeZone={bundle.festSettings.timezone}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {!hasPublishedSchedule && (
        <EmptyState
          icon={CalendarClock}
          title="To be announced"
          description="Event times and match fixtures will appear here once they are confirmed."
        />
      )}
      {hasPublishedSchedule && filtered.length === 0 && (
        <EmptyState
          icon={Search}
          title="No events match"
          description="Try changing your filters to see more events."
        >
          <Button asChild size="sm" variant="secondary">
            <Link href="/events">Reset filters</Link>
          </Button>
        </EmptyState>
      )}
      {(view === "list" || view === "timeline") && (
        <button
          type="button"
          className="bg-court-blue text-on-accent fixed right-4 bottom-24 z-20 min-h-11 rounded-full px-4 text-sm font-bold shadow-lg"
          onClick={() => {
            if (view === "timeline")
              document
                .getElementById("timeline-now")
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
            else setParam("view", "live");
          }}
        >
          Live now
        </button>
      )}
    </section>
  );
}
