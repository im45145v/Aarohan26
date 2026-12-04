"use client";

import * as Ably from "ably";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { offlineDb } from "@/lib/offline-db";
import { fixtureDay, matchesFixtureFilters } from "@/lib/fixture-filter";
import { collegeMedals } from "@/lib/medals";
import { formatEventDateTime } from "@/lib/time";

type Fixture = {
  _id: string;
  eventId: string;
  round: number;
  matchNo: number;
  status: string;
  sides?: { label: string; collegeId?: string; teamId?: string }[];
  score?: { sides?: number[] };
  slot?: { start?: string; venueId?: string };
};
type Payload = {
  fixtures: Fixture[];
  tally: { collegeId: string; gold: number; silver: number; bronze: number; points: number }[];
  results?: { eventId: string; placings: { rank: number; collegeId: string }[] }[];
  collegeNames: Record<string, string>;
  eventNames: Record<string, string>;
  venueSlugs: Record<string, string>;
  updatedAt: string;
  venueNames?: Record<string, string>;
  sportNames?: Record<string, string>;
  eventSports?: Record<string, string>;
};
type PersonalScope = { collegeIds: string[]; teamIds: string[] };
const tabs = ["Live now", "Fixtures", "Brackets", "Medals"] as const;
type Tab = (typeof tabs)[number];

export function ScoresExplorer() {
  const searchParams = useSearchParams();
  const [selectedTab, setTab] = useState<Tab | null>(null);
  const tab = selectedTab ?? (searchParams.get("view") === "medals" ? "Medals" : "Live now");
  const [data, setData] = useState<Payload | null>(null);
  const [freshAt, setFreshAt] = useState<number | null>(null);
  const [clock, setClock] = useState<number | null>(null);
  const [stale, setStale] = useState(false);
  const [message, setMessage] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [dayFilter, setDayFilter] = useState("");
  const [sportFilter, setSportFilter] = useState("");
  const [venueFilter, setVenueFilter] = useState("");
  const [mine, setMine] = useState<"" | "college" | "teams">("");
  const [personal, setPersonal] = useState<PersonalScope | null>(null);
  const [personalError, setPersonalError] = useState(false);
  const [pointsView, setPointsView] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadPersonal() {
      try {
        const response = await fetch("/api/me/registrations", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Personal filters unavailable.");
        const scope = (await response.json()) as PersonalScope;
        if (!controller.signal.aborted) setPersonal(scope);
      } catch {
        if (!controller.signal.aborted) setPersonalError(true);
      }
    }
    void loadPersonal();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/scores", { cache: "no-store" });
        if (!response.ok) throw new Error("Scores request failed.");
        const next = (await response.json()) as Payload;
        const now = Date.now();
        if (!active) return;
        setData(next);
        setFreshAt(now);
        setClock(now);
        setStale(false);
        setMessage("");
        try {
          await offlineDb?.catalog.put({ key: "scores", value: next, updatedAt: now });
        } catch {
          if (active) setMessage("Scores are current, but could not be saved for offline use.");
        }
      } catch {
        if (!active) return;
        setStale(true);
        setMessage("Unable to refresh scores. Showing last saved results if available.");
        try {
          const cached = await offlineDb?.catalog.get("scores");
          if (active && cached?.value) {
            setData(cached.value as Payload);
            setFreshAt(cached.updatedAt);
            setClock(Date.now());
          }
        } catch {
          if (active) setMessage("Scores and offline storage are unavailable.");
        }
      } finally {
        inFlight = false;
      }
    };
    void load();
    const poll = window.setInterval(() => void load(), 20_000);
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    const client = new Ably.Realtime({ authUrl: "/api/ably/token", authMethod: "GET" });
    const channel = client.channels.get("scores:live");
    const refresh = () => {
      void load();
    };
    void channel.subscribe("score.update", refresh).catch(() => {
      // The polling fallback remains active when realtime is unavailable.
    });
    return () => {
      active = false;
      window.clearInterval(poll);
      window.clearInterval(timer);
      channel.unsubscribe("score.update", refresh);
      client.close();
    };
  }, []);

  const fixtures = (data?.fixtures ?? []).filter(
    (fixture) =>
      matchesFixtureFilters(
        fixture,
        {
          eventId: eventFilter,
          day: dayFilter,
          sportId: sportFilter,
          venueId: venueFilter,
          mine,
          collegeIds: personal?.collegeIds ?? [],
          teamIds: personal?.teamIds ?? [],
        },
        data?.eventSports ?? {},
      ) &&
      (tab !== "Live now" || fixture.status === "live"),
  );
  const days = [
    ...new Set(
      (data?.fixtures ?? []).flatMap((fixture) =>
        fixture.slot?.start ? [fixtureDay(fixture.slot.start)] : [],
      ),
    ),
  ].sort();
  const timeGroups = [...new Set(fixtures.map((fixture) => fixture.slot?.start ?? ""))].sort(
    (a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b)),
  );
  const tally = [...(data?.tally ?? [])];
  if (pointsView)
    tally.sort(
      (a, b) =>
        b.points - a.points || b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze,
    );
  const elapsed =
    freshAt !== null && clock !== null ? Math.max(0, Math.floor((clock - freshAt) / 1000)) : null;

  function card(fixture: Fixture) {
    const venue = fixture.slot?.venueId && data?.venueSlugs?.[fixture.slot.venueId];
    return (
      <article
        key={fixture._id}
        className="border-hairline bg-surface space-y-2 rounded-lg border p-4"
      >
        <div className="flex flex-wrap justify-between gap-2 text-xs">
          <span
            className={fixture.status === "live" && !stale ? "text-live font-bold" : "text-muted"}
          >
            {fixture.status === "live" && stale
              ? "Last reported live"
              : fixture.status.toUpperCase()}
          </span>
          {venue && (
            <Link
              className="text-accent font-semibold"
              href={`/map?venue=${encodeURIComponent(venue)}`}
            >
              Show on map
            </Link>
          )}
        </div>
        <p className="text-muted text-sm">
          {data?.eventNames[fixture.eventId] ?? "Event"} · Round {fixture.round}, match{" "}
          {fixture.matchNo}
        </p>
        {fixture.slot?.start && (
          <p className="text-muted text-sm">{formatEventDateTime(fixture.slot.start)}</p>
        )}
        <div className="flex items-center justify-between gap-3">
          <strong>{fixture.sides?.[0]?.label ?? "TBD"}</strong>
          <span className="font-bold tabular-nums">
            {fixture.score?.sides?.[0] ?? "-"} : {fixture.score?.sides?.[1] ?? "-"}
          </span>
          <strong>{fixture.sides?.[1]?.label ?? "TBD"}</strong>
        </div>
      </article>
    );
  }

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Scores</h1>
        <p className="text-muted mt-1 text-xs">
          {elapsed === null
            ? "Loading scores..."
            : `${stale ? "Last updated" : "Updated"} ${elapsed}s ago`}
        </p>
        {message && (
          <p role="status" className="text-muted mt-1 text-sm">
            {message}
          </p>
        )}
      </div>
      <div className="bg-tint flex flex-wrap gap-1 rounded-xl p-1" role="tablist">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`min-h-11 flex-1 rounded-lg px-2 text-sm ${tab === name ? "active-ribbon bg-surface text-fg-strong font-bold" : "text-muted"}`}
          >
            {name}
          </button>
        ))}
      </div>
      {tab !== "Medals" && (
        <div className="flex flex-wrap gap-3">
          <label className="block text-sm">
            Event
            <select
              value={eventFilter}
              onChange={(event) => setEventFilter(event.target.value)}
              className="ml-2 min-h-11 rounded border p-2"
            >
              <option value="">All events</option>
              {Object.entries(data?.eventNames ?? {}).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Day
            <select
              value={dayFilter}
              onChange={(event) => setDayFilter(event.target.value)}
              className="ml-2 min-h-11 rounded border p-2"
            >
              <option value="">All days</option>
              {days.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Sport
            <select
              value={sportFilter}
              onChange={(event) => setSportFilter(event.target.value)}
              className="ml-2 min-h-11 rounded border p-2"
            >
              <option value="">All sports</option>
              {Object.entries(data?.sportNames ?? {}).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Venue
            <select
              value={venueFilter}
              onChange={(event) => setVenueFilter(event.target.value)}
              className="ml-2 min-h-11 rounded border p-2"
            >
              <option value="">All venues</option>
              {Object.entries(data?.venueNames ?? {}).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {personal && (personal.collegeIds.length > 0 || personal.teamIds.length > 0) && (
            <label className="block text-sm">
              Show
              <select
                value={mine}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "" || value === "college" || value === "teams") setMine(value);
                }}
                className="ml-2 min-h-11 rounded border p-2"
              >
                <option value="">All fixtures</option>
                {personal.collegeIds.length > 0 && <option value="college">My college</option>}
                {personal.teamIds.length > 0 && <option value="teams">My teams</option>}
              </select>
            </label>
          )}
          {personalError && (
            <p role="status" className="text-muted text-sm">
              Personal filters are unavailable; connect to load them.
            </p>
          )}
        </div>
      )}
      {tab === "Medals" ? (
        <div className="space-y-2">
          <button
            type="button"
            className="text-accent min-h-11"
            onClick={() => setPointsView(!pointsView)}
          >
            {pointsView ? "Rank by medals" : "Rank by points"}
          </button>
          {tally.map((row) => (
            <article
              key={row.collegeId}
              className={`bg-surface rounded-lg border p-4 ${personal?.collegeIds.includes(row.collegeId) ? "border-accent" : "border-hairline"}`}
            >
              <strong>{data?.collegeNames[row.collegeId] ?? "College"}</strong>
              {personal?.collegeIds.includes(row.collegeId) && (
                <span className="text-accent ml-2 text-sm font-semibold">Your college</span>
              )}
              <p className="text-muted text-sm">
                <span className="text-trophy-gold-text font-bold">{row.gold} gold</span>
                {" · "}
                {row.silver} silver · {row.bronze} bronze · {row.points} points
              </p>
              <details className="mt-2 text-sm">
                <summary className="text-accent min-h-11 cursor-pointer py-3 font-semibold">
                  Events behind these medals
                </summary>
                <ul className="space-y-1">
                  {collegeMedals(data?.results ?? [], row.collegeId).map((medal, index) => (
                    <li key={`${medal.eventId}-${medal.rank}-${index}`}>
                      <span className={medal.rank === 1 ? "text-trophy-gold-text font-bold" : ""}>
                        {["", "Gold", "Silver", "Bronze"][medal.rank]}
                      </span>{" "}
                      · {data?.eventNames[medal.eventId] ?? "Event"}
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          ))}
          {!tally.length && <p className="text-muted text-sm">Medal results: To be announced.</p>}
        </div>
      ) : tab === "Brackets" ? (
        <div className="flex gap-4 overflow-x-auto">
          {[...new Set(fixtures.map((fixture) => fixture.round))]
            .sort((a, b) => a - b)
            .map((round) => (
              <section key={round} className="w-72 shrink-0 space-y-2">
                <h2 className="font-bold">Round {round}</h2>
                {fixtures.filter((fixture) => fixture.round === round).map(card)}
              </section>
            ))}
          {!fixtures.length && (
            <p className="text-muted text-sm">Fixture schedule: To be announced.</p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {tab === "Fixtures"
            ? timeGroups.map((start) => (
                <section key={start || "unscheduled"} className="space-y-2">
                  <h2 className="font-bold">
                    {start ? formatEventDateTime(start) : "Time to be announced"}
                  </h2>
                  {fixtures.filter((fixture) => (fixture.slot?.start ?? "") === start).map(card)}
                </section>
              ))
            : fixtures.map(card)}
          {!fixtures.length && (
            <p className="text-muted text-sm">
              {tab === "Live now"
                ? "No live matches right now."
                : "Fixture schedule: To be announced."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
