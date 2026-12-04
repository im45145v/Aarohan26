"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { offlineDb } from "@/lib/offline-db";
import { formatEventDateTime } from "@/lib/time";
import type { CatalogEvent, CatalogVenue } from "@/server/events";

type Bundle = {
  venues: CatalogVenue[];
  events: CatalogEvent[];
  festSettings: { timezone: string };
};
type MapScores = {
  fixtures: {
    _id: string; eventId: string; status: string;
    slot?: { start?: string; venueId?: string };
    sides?: { label: string }[];
  }[];
  venueSlugs: Record<string, string>;
  eventNames: Record<string, string>;
};

export function VenueMap() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [error, setError] = useState("");
  const [scores, setScores] = useState<MapScores | null>(null);
  const [scoresStale, setScoresStale] = useState(false);
  const [scoresStorageError, setScoresStorageError] = useState(false);
  const [clock, setClock] = useState<number | null>(null);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    async function load() {
      let cached;
      try {
        cached = await offlineDb?.catalog.get("bundle");
      } catch {
        if (active) setError("Offline map storage is unavailable.");
      }
      if (active && cached?.value) {
        setBundle(cached.value as Bundle);
        setCachedAt(cached.updatedAt);
      }
      try {
        const response = await fetch("/api/catalog", { cache: "no-store" });
        if (!response.ok) throw new Error("Catalog request failed");
        const next = await response.json() as Bundle;
        if (!active) return;
        setBundle(next);
        setCachedAt(null);
        setError("");
        try {
          await offlineDb?.catalog.put({ key: "bundle", value: next, updatedAt: Date.now() });
        } catch {
          if (active) setError("The map is current, but could not be saved for offline use.");
        }
      } catch {
        if (active) setError(cached?.value
          ? "Showing the last saved map. Connect to refresh."
          : "Map data is unavailable. Connect to load the venues.");
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/scores", { cache: "no-store" });
        if (!response.ok) throw new Error("Scores request failed.");
        const next = await response.json() as MapScores;
        if (active) { setScores(next); setScoresStale(false); setClock(Date.now()); }
        try {
          await offlineDb?.catalog.put({ key: "scores", value: next, updatedAt: Date.now() });
          if (active) setScoresStorageError(false);
        } catch {
          if (active) setScoresStorageError(true);
        }
      } catch {
        try {
          const cached = await offlineDb?.catalog.get("scores");
          if (active && cached?.value) setScores(cached.value as MapScores);
        } catch {
          if (active) setScoresStorageError(true);
        }
        if (active) { setScoresStale(true); setClock(Date.now()); }
      } finally { inFlight = false; }
    }
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const selected = bundle?.venues.find((venue) => venue.slug === selectedSlug);
  const filtered = useMemo(() => (bundle?.venues ?? []).filter((venue) =>
    (!kind || venue.kind === kind) && `${venue.name} ${venue.kind ?? ""}`.toLowerCase().includes(query.toLowerCase()),
  ), [bundle, kind, query]);
  const kinds = [...new Set((bundle?.venues ?? []).map((venue) => venue.kind).filter(Boolean))].sort();
  const visibleSlug = selectedSlug ?? (typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("venue")
    : null);
  const visible = selected ?? bundle?.venues.find((venue) => venue.slug === visibleSlug);
  const upcoming = (bundle?.events ?? []).flatMap((event) =>
    event.slots.filter((slot) => slot.venue.slug === visible?.slug && clock !== null && new Date(slot.end).getTime() >= clock)
      .map((slot) => ({ title: event.title, slug: event.slug, ...slot })),
  ).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  const venueFixtures = (scores?.fixtures ?? []).filter((fixture) =>
    fixture.slot?.venueId && scores?.venueSlugs[fixture.slot.venueId] === visible?.slug,
  );
  const liveFixture = venueFixtures.find((fixture) => fixture.status === "live");
  const nextFixture = venueFixtures.filter((fixture) =>
    fixture.status === "scheduled" && fixture.slot?.start && clock !== null && new Date(fixture.slot.start).getTime() >= clock,
  ).sort((a, b) => (a.slot?.start ?? "").localeCompare(b.slot?.start ?? ""))[0];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">Campus map</h1>
      {error && <p role="status" className="text-muted text-sm">{error}{cachedAt ? ` Saved ${formatEventDateTime(cachedAt)}.` : ""}</p>}
      <div className="flex items-center gap-2 rounded-full border border-hairline bg-surface p-2">
        <Search className="ml-2 h-5 w-5 text-muted" />
        <input aria-label="Search venues" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search venue or kind" className="min-h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <label className="block text-sm">Find
        <select value={kind} onChange={(event) => setKind(event.target.value)} className="ml-2 min-h-11 rounded-full border border-hairline bg-surface px-3">
          <option value="">All venues</option>
          {kinds.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      {kinds.length > 0 && <p className="text-muted text-xs">Venue types: {kinds.join(" · ")}</p>}
      <p className="text-muted text-sm">Use the zoom controls or pinch to zoom the page.</p>
      <div className="flex gap-2">
        <button type="button" className="min-h-11 rounded-full border px-4" onClick={() => setZoom((value) => Math.max(1, value - 0.5))}>Zoom out</button>
        <button type="button" className="min-h-11 rounded-full border px-4" onClick={() => setZoom((value) => Math.min(3, value + 0.5))}>Zoom in</button>
      </div>
      <div className="overflow-auto rounded-xl border border-hairline">
        <div className="relative aspect-[4/3]" style={{ width: `${zoom * 100}%` }}>
          <Image src="/maps/campus.svg" alt="Placeholder campus map" fill sizes="100vw" className="object-fill" />
          {filtered.map((venue) => venue.mapPoint && (
            <button key={venue.id} type="button" aria-label={venue.name}
              onClick={() => setSelectedSlug(venue.slug)}
              className={`absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full ${visibleSlug === venue.slug ? "bg-court-blue text-white" : "border border-hairline bg-surface text-accent"}`}
              style={{ left: `${venue.mapPoint.x}%`, top: `${venue.mapPoint.y}%` }}>
              <MapPin className="h-5 w-5" />
            </button>
          ))}
        </div>
      </div>
      {visible && <article className="rounded-lg border border-hairline bg-surface p-4">
        <h2 className="font-bold">{visible.name}</h2>
        <p className="text-muted mt-1 text-sm">{visible.notes || visible.kind}</p>
        {(liveFixture || nextFixture) && <div className="mt-3 space-y-2 text-sm">
          {liveFixture && <p><strong>{scoresStale ? "Last reported live" : "Live"}</strong> · {scores?.eventNames[liveFixture.eventId] ?? "Event"}: {liveFixture.sides?.map((side) => side.label).join(" vs ")}</p>}
          {nextFixture && <p><strong>Next fixture</strong> · {scores?.eventNames[nextFixture.eventId] ?? "Event"}: {nextFixture.sides?.map((side) => side.label).join(" vs ")} · {formatEventDateTime(nextFixture.slot!.start!)}</p>}
        </div>}
        {scoresStale && <p className="text-muted mt-2 text-xs">Fixture information may be out of date.</p>}
        {scoresStorageError && <p role="status" className="text-muted mt-2 text-xs">Offline fixture storage is unavailable.</p>}
        {upcoming.length > 0 ? <ul className="mt-3 space-y-2 text-sm">{upcoming.map((event) =>
          <li key={`${event.slug}-${event.start}`}>
            <a className="text-accent font-semibold" href={`/events/${event.slug}`}>{event.title}</a>
            {" · "}{formatEventDateTime(event.start, bundle?.festSettings.timezone)}
          </li>,
        )}</ul> : <p className="text-muted mt-2 text-sm">No upcoming events at this venue.</p>}
      </article>}
      {!visible && visibleSlug && bundle && <p className="text-muted text-sm">That venue could not be found.</p>}
    </section>
  );
}
