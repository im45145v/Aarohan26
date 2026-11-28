"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";

type Venue = { _id: string; name: string; slug: string; kind: string; mapPoint?: { x: number; y: number }; notes?: string };

export function VenueMap() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [selected, setSelected] = useState<Venue | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.ok ? r.json() : null).then((catalog) => {
      if (catalog?.venues) setVenues(catalog.venues);
    }).catch(() => undefined);
    const slug = new URLSearchParams(window.location.search).get("venue");
    if (slug) {
      window.queueMicrotask(() =>
        setSelected({ _id: "", name: slug, slug, kind: "", mapPoint: undefined }),
      );
    }
  }, []);

  const filtered = useMemo(
    () => venues.filter((venue) => venue.name.toLowerCase().includes(query.toLowerCase()) || venue.kind.toLowerCase().includes(query.toLowerCase())),
    [venues, query],
  );
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">Campus map</h1>
      <div className="sticky top-16 z-10 flex gap-2 rounded-full border border-hairline bg-white/90 p-2 shadow-sm">
        <Search className="ml-2 h-5 w-5 self-center text-muted" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find or search venues" className="min-h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-hairline bg-[#eef2ff]">
        <img src="/maps/campus.svg" alt="Campus venue map" className="h-full w-full object-contain" />
        {filtered.map((venue) => venue.mapPoint && (
          <button
            key={venue._id}
            type="button"
            aria-label={venue.name}
            onClick={() => setSelected(venue)}
            className={`absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full ${selected?.slug === venue.slug ? "bg-accent text-white" : "border border-hairline bg-white text-accent"} grid place-items-center shadow-sm`}
            style={{ left: `${venue.mapPoint.x}%`, top: `${venue.mapPoint.y}%` }}
          >
            <MapPin className="h-5 w-5" />
          </button>
        ))}
      </div>
      {selected && (
        <article className="rounded-lg border border-hairline bg-white p-4">
          <h2 className="font-bold">{selected.name}</h2>
          <p className="text-muted mt-1 text-sm">{selected.notes ?? "No fixture details published for this venue."}</p>
        </article>
      )}
    </section>
  );
}
