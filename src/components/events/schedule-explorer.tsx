"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Search, Star, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { CatalogEvent, CatalogSport, CatalogVenue } from "@/server/events";
import { offlineDb, type LocalStar } from "@/lib/offline-db";
import { liveAndNext } from "@/lib/schedule";
import { formatEventTime, nextDate, startOfZonedDay } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { EventTile } from "./catalog";

type Bundle = {
  events: CatalogEvent[];
  sports: CatalogSport[];
  venues: CatalogVenue[];
  festSettings: { name: string; timezone: string; startDate: string; endDate: string };
};

const viewValues = ["list", "timeline", "sport", "venue", "live"] as const;
type View = (typeof viewValues)[number];

export function ScheduleExplorer({ initial, initialView }: { initial: Bundle; initialView: View }) {
  const router = useRouter();
  const params = useSearchParams();
  const [bundle, setBundle] = useState(initial);
  const [stars, setStars] = useState<LocalStar[]>([]);
  const [freshAt, setFreshAt] = useState<number | null>(null);
  const [mineIds, setMineIds] = useState<string[]>([]);
  const view = viewValues.includes(params.get("view") as View)
    ? (params.get("view") as View)
    : initialView;

  useEffect(() => {
    let active = true;
    async function load() {
      if (offlineDb) {
        const local = await offlineDb.catalog.get("bundle");
        if (local?.value && active) {
          setBundle(local.value as Bundle);
          setFreshAt(local.updatedAt);
        }
        setStars(await offlineDb.stars.filter((star) => star.following).toArray());
      }
      if (!navigator.onLine) return;
      try {
        const versionResponse = await fetch("/api/catalog/version", { cache: "no-store" });
        if (!versionResponse.ok) return;
        const { version } = (await versionResponse.json()) as { version: string };
        const localVersion = offlineDb ? await offlineDb.meta.get("catalog-version") : undefined;
        if (localVersion?.value === version && offlineDb) return;
        const response = await fetch("/api/catalog", { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as Bundle;
        if (!active) return;
        setBundle(next);
        setFreshAt(Date.now());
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
  const dayParam = params.get("day");
  const mine = params.get("mine") === "1";
  const following = params.get("following") === "1";
  const search = (params.get("q") || "").trim().toLowerCase();

  const filtered = useMemo(() => {
    return bundle.events.filter((event) => {
      if (sportParam && event.sport.slug !== sportParam) return false;
      if (venueParam && !event.slots.some((slot) => slot.venue.slug === venueParam)) return false;
      if (dayParam && !event.slots.some((slot) => slot.start.slice(0, 10) === dayParam))
        return false;
      if (mine && !mineIds.includes(event.id)) return false;
      if (
        following &&
        !stars.some((star) => star.targetType === "event" && star.targetId === event.id)
      )
        return false;
      if (search && !`${event.title} ${event.sport.name}`.toLowerCase().includes(search))
        return false;
      return true;
    });
  }, [bundle.events, sportParam, venueParam, dayParam, mine, following, mineIds, stars, search]);

  const now = new Date();
  const live = liveAndNext(filtered, now);

  const byTime = useMemo(() => {
    const map = new Map<string, CatalogEvent[]>();
    for (const event of filtered) {
      const slot = event.slots[0];
      if (!slot) continue;
      const key = formatEventTime(slot.start, bundle.festSettings.timezone);
      map.set(key, [...(map.get(key) || []), event]);
    }
    return [...map.entries()];
  }, [filtered, bundle.festSettings.timezone]);

  return (
    <section className="space-y-4" aria-label="Schedule">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Explore events</h2>
          {freshAt && (
            <p className="text-muted text-xs">
              Schedule cached {new Date(freshAt).toLocaleTimeString("en-IN")}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <label className="rounded-pill bg-surface flex min-h-11 items-center gap-2 border px-3">
            <Search className="size-4" />
            <span className="sr-only">Search events</span>
            <input
              className="w-28 bg-transparent text-sm outline-none"
              defaultValue={params.get("q") || ""}
              onChange={(event) => setParam("q", event.target.value || null)}
            />
          </label>
          <Button
            variant={mine ? "default" : "secondary"}
            size="sm"
            onClick={() => setParam("mine", mine ? null : "1")}
          >
            My plan
          </Button>
          <Button
            variant={following ? "default" : "secondary"}
            size="sm"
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
            className={`rounded-tag min-h-11 px-2 text-xs capitalize ${view === value ? "bg-surface text-accent font-bold" : "text-fg"}`}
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
          className="rounded-pill bg-surface flex min-h-11 items-center gap-2 border px-3 text-sm"
          onClick={() => setParam("filter", "1")}
        >
          <SlidersHorizontal className="size-4" /> Filter
        </button>
      </div>

      <nav aria-label="Event day" className="rounded-card bg-tint flex overflow-x-auto">
        {[
          { value: "", label: "All" },
          {
            value: bundle.festSettings.startDate,
            label: formatEventTime(
              startOfZonedDay(bundle.festSettings.startDate, bundle.festSettings.timezone),
              bundle.festSettings.timezone,
            ),
          },
          {
            value: nextDate(bundle.festSettings.startDate),
            label: formatEventTime(
              startOfZonedDay(
                nextDate(bundle.festSettings.startDate),
                bundle.festSettings.timezone,
              ),
              bundle.festSettings.timezone,
            ),
          },
          {
            value: nextDate(nextDate(bundle.festSettings.startDate)),
            label: formatEventTime(
              startOfZonedDay(
                nextDate(nextDate(bundle.festSettings.startDate)),
                bundle.festSettings.timezone,
              ),
              bundle.festSettings.timezone,
            ),
          },
        ].map(({ value, label }) => (
          <button
            key={value || "all"}
            className={`min-h-11 shrink-0 border-b-2 px-4 py-3 text-xs ${dayParam === value || (!dayParam && !value) ? "border-accent text-accent font-bold" : "text-fg border-transparent"}`}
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

      {view === "live" && (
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

      {view === "list" && (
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
        </div>
      )}

      {view === "timeline" && (
        <div className="overflow-x-auto">
          <div className="grid min-w-[700px] grid-cols-4 gap-3">
            {venues.map((venue) => (
              <section key={venue.id} className="rounded-card border p-3">
                <h3 className="font-bold">{venue.name}</h3>
                {filtered
                  .filter((event) => event.slots.some((slot) => slot.venue.id === venue.id))
                  .map((event) => (
                    <Link
                      key={event.id}
                      href={`/events/${event.slug}`}
                      className="bg-tint rounded-card mt-3 block p-3 text-sm font-semibold"
                    >
                      {formatEventTime(event.slots[0].start, bundle.festSettings.timezone)} ·{" "}
                      {event.title}
                    </Link>
                  ))}
              </section>
            ))}
          </div>
        </div>
      )}

      {view === "sport" && (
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

      {view === "venue" && (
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

      {filtered.length === 0 && (
        <p className="text-muted rounded-card border p-6 text-center text-sm">
          No events match this view. Reset filters to see more.
        </p>
      )}
    </section>
  );
}
