"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fixtureTimeInput, fixtureTimeWithOffset } from "@/lib/fixture-time";

type Entrant = { id: string; label: string; resultId: string; collegeId: string };
type Placing = { rank: number; entrantId: string };
type Venue = { id: string; name: string };
type Fixture = {
  id: string; round: number; matchNo: number; status: string;
  start: string; venueId: string;
  sides: { label: string; ready: boolean }[]; scores: number[];
};

export function FixtureWorkspace({ eventId, title, participation, initialEntrants, initialPlacings, venues, fixtures }: {
  eventId: string; title: string; participation: "solo" | "team";
  initialEntrants: Entrant[]; initialPlacings: Placing[]; venues: Venue[]; fixtures: Fixture[];
}) {
  const router = useRouter();
  const [entrants, setEntrants] = useState(initialEntrants);
  const [format, setFormat] = useState("elimination");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function move(index: number, direction: -1 | 1) {
    setEntrants((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  async function generate() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/fixtures/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, format, seedIds: entrants.map((entrant) => entrant.id) }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not generate fixtures.");
      router.refresh();
      setMessage("Fixtures generated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not generate fixtures.");
    } finally { setBusy(false); }
  }

  return <section className="space-y-4">
    <h1 className="text-xl font-bold">{title}: fixtures and scores</h1>
    {!fixtures.length ? <section className="space-y-3 rounded-card border border-hairline bg-surface p-4">
      <h2 className="font-bold">Seed confirmed entrants</h2>
      <p className="text-muted text-sm">Reorder everyone before generating fixtures. This cannot replace existing fixtures.</p>
      {entrants.map((entrant, index) => <div key={entrant.id} className="flex items-center gap-2">
        <span className="flex-1">{index + 1}. {entrant.label}</span>
        <button type="button" className="min-h-11 px-2 text-accent" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${entrant.label} up`}>Up</button>
        <button type="button" className="min-h-11 px-2 text-accent" disabled={index === entrants.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${entrant.label} down`}>Down</button>
      </div>)}
      {entrants.length < 2 && <p className="text-muted text-sm">At least two confirmed entrants are needed.</p>}
      <label className="block text-sm">Format
        <select value={format} onChange={(event) => setFormat(event.target.value)} className="ml-2 min-h-11 rounded border p-2">
          <option value="elimination">Single elimination</option>
          <option value="round-robin">Round robin</option>
        </select>
      </label>
      <button type="button" disabled={busy || entrants.length < 2} onClick={generate} className="min-h-11 rounded-full bg-court-blue px-4 font-bold text-on-accent disabled:opacity-50">Generate fixtures</button>
    </section> : <>
      <SideSwap eventId={eventId} fixtures={fixtures} />
      {fixtures.map((fixture) => <ScoreEditor key={fixture.id} eventId={eventId} fixture={fixture} venues={venues} />)}
    </>}
    {message && <p role="status">{message}</p>}
    <ResultEditor eventId={eventId} participation={participation} entrants={initialEntrants} initialPlacings={initialPlacings} />
  </section>;
}

function SideSwap({ eventId, fixtures }: { eventId: string; fixtures: Fixture[] }) {
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const choices = fixtures.filter((fixture) => fixture.round === 1 &&
    (["scheduled", "postponed"].includes(fixture.status) ||
      (fixture.status === "completed" && fixture.sides.filter((side) => side.ready).length === 1)))
    .flatMap((fixture) => fixture.sides.flatMap((side, index) => side.ready
      ? [{ value: `${fixture.id}:${index}`, label: `Match ${fixture.matchNo}: ${side.label}` }]
      : []));

  async function swap() {
    const position = (value: string) => {
      const [fixtureId, side] = value.split(":");
      return { fixtureId, side: Number(side) };
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/fixtures/sides", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, first: position(first), second: position(second) }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not change sides.");
      setMessage("Sides updated.");
      setFirst("");
      setSecond("");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not change sides.");
    } finally { setBusy(false); }
  }

  return <details className="rounded-card border border-hairline bg-surface p-4 text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold text-accent">Edit fixture sides</summary>
    <p className="text-muted">Swap confirmed entrants in unstarted first-round fixtures. In round robin, swap sides within one fixture only.</p>
    {[{ label: "First entrant", value: first, set: setFirst }, { label: "Second entrant", value: second, set: setSecond }].map((field) =>
      <label key={field.label} className="mt-3 block">{field.label}
        <select value={field.value} onChange={(event) => field.set(event.target.value)} className="mt-1 block min-h-11 w-full rounded border p-2">
          <option value="">Select an entrant</option>
          {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      </label>)}
    <button type="button" disabled={busy || !first || !second || first === second} onClick={swap}
      className="mt-3 min-h-11 rounded-full border px-4 disabled:opacity-50">Swap sides</button>
    {message && <p role="status" className="mt-2">{message}</p>}
  </details>;
}

function ResultEditor({ eventId, participation, entrants, initialPlacings }: {
  eventId: string; participation: "solo" | "team"; entrants: Entrant[]; initialPlacings: Placing[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(() => {
    const bronze = initialPlacings.filter((placing) => placing.rank === 3);
    return [
      initialPlacings.find((placing) => placing.rank === 1)?.entrantId ?? "",
      initialPlacings.find((placing) => placing.rank === 2)?.entrantId ?? "",
      bronze[0]?.entrantId ?? "",
      bronze[1]?.entrantId ?? "",
    ];
  });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const labels = ["Gold", "Silver", "Bronze", "Shared bronze"];

  async function save() {
    const chosen = selected.filter(Boolean);
    if (!chosen.length || new Set(chosen).size !== chosen.length) {
      setMessage("Select at least one placing, with a different entrant for each medal.");
      return;
    }
    if (chosen.some((id) => !entrants.some((entrant) => entrant.resultId === id))) {
      setMessage("Replace or clear entrants who are no longer confirmed before saving.");
      return;
    }
    const placings = selected.flatMap((id, index) => {
      const entrant = entrants.find((candidate) => candidate.resultId === id);
      if (!entrant) return [];
      return [{
        rank: Math.min(index + 1, 3),
        collegeId: entrant.collegeId,
        ...(participation === "team" ? { teamId: entrant.resultId } : { userId: entrant.resultId }),
      }];
    });
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/results", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, placings }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save results.");
      setMessage("Results saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save results.");
    } finally { setBusy(false); }
  }

  return <section className="space-y-3 rounded-card border border-hairline bg-surface p-4">
    <h2 className="font-bold">Final placings</h2>
    <p className="text-muted text-sm">Choose confirmed entrants. A second bronze is optional.</p>
    {labels.map((label, index) => <label key={label} className="block text-sm">
      {label}
      <select value={selected[index]} onChange={(event) => {
        const value = event.target.value;
        setSelected((current) => current.map((item, position) => position === index ? value : item));
      }} className="mt-1 block min-h-11 w-full rounded border p-2">
        <option value="">Not awarded</option>
        {selected[index] && !entrants.some((entrant) => entrant.resultId === selected[index]) &&
          <option value={selected[index]}>Previously saved entrant (no longer confirmed)</option>}
        {entrants.map((entrant) => <option key={entrant.id} value={entrant.resultId}>{entrant.label}</option>)}
      </select>
    </label>)}
    <button type="button" disabled={busy} onClick={save} className="min-h-11 rounded-full bg-court-blue px-4 font-bold text-on-accent disabled:opacity-50">Save results</button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}

function ScoreEditor({ eventId, fixture, venues }: { eventId: string; fixture: Fixture; venues: Venue[] }) {
  const router = useRouter();
  const [scores, setScores] = useState<[string, string]>([String(fixture.scores[0] ?? 0), String(fixture.scores[1] ?? 0)]);
  const [winner, setWinner] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [start, setStart] = useState(() => fixtureTimeInput(fixture.start));
  const [venueId, setVenueId] = useState(fixture.venueId);
  const [scheduleMessage, setScheduleMessage] = useState("");
  const ready = fixture.sides.length === 2 && fixture.sides.every((side) => side.ready);
  async function save(status: "live" | "completed") {
    if (scores.some((score) => !/^\d+$/.test(score) || !Number.isSafeInteger(Number(score)))) {
      setMessage("Enter a non-negative whole-number score for each side.");
      return;
    }
    if (status === "completed" && !winner) {
      setMessage("Choose the winning side before completing the match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/fixtures", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, round: fixture.round, matchNo: fixture.matchNo, status,
          scores: scores.map(Number), ...(status === "completed" ? { winnerSide: Number(winner) } : {}) }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save score.");
      setMessage("Score saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save score.");
    } finally { setBusy(false); }
  }
  async function schedule(status: "scheduled" | "postponed" | "cancelled") {
    if (status === "cancelled" && !window.confirm("Cancel this fixture? This cannot be undone.")) return;
    setBusy(true);
    setScheduleMessage("");
    try {
      const response = await fetch("/api/staff/fixtures/schedule", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, fixtureId: fixture.id, status,
          ...(status === "scheduled" ? { start: fixtureTimeWithOffset(start), venueId } : {}) }),
      });
      const body = await response.json() as { error?: string; changed?: boolean };
      if (!response.ok) throw new Error(body.error ?? "Could not update the schedule.");
      setScheduleMessage(body.changed ? "Schedule saved; affected registrants were notified in their inbox." : "Schedule is unchanged.");
      router.refresh();
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : "Could not update the schedule.");
    } finally { setBusy(false); }
  }
  return <article className="space-y-3 rounded-card border border-hairline bg-surface p-4">
    <p className="text-muted text-sm">Round {fixture.round} · Match {fixture.matchNo} · {fixture.status}</p>
    {fixture.sides.map((side, index) => <label key={index} className="flex items-center justify-between gap-3">
      <span>{side.label}</span>
      <input type="number" min="0" step="1" aria-label={`${side.label} score`} value={scores[index]}
        disabled={!ready || fixture.status === "completed" || fixture.status === "postponed" || fixture.status === "cancelled"}
        onChange={(event) => setScores((current) => index === 0 ? [event.target.value, current[1]] : [current[0], event.target.value])}
        className="w-20 rounded border p-2" />
    </label>)}
    {ready && fixture.status !== "completed" && fixture.status !== "postponed" && fixture.status !== "cancelled" && <>
      <label className="block text-sm">Winner
        <select value={winner} onChange={(event) => setWinner(event.target.value)} className="ml-2 min-h-11 rounded border p-2">
          <option value="">Select a winner</option>
          {fixture.sides.map((side, index) => <option key={index} value={index}>{side.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save("live")} className="min-h-11 rounded-full border px-4">Save live score</button>
        <button type="button" disabled={busy} onClick={() => save("completed")} className="min-h-11 rounded-full bg-court-blue px-4 text-on-accent">Complete match</button>
      </div>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {["scheduled", "postponed"].includes(fixture.status) && <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-accent">Schedule or postpone</summary>
      <div className="space-y-3">
        <label className="block">Start time (India time)
          <input type="datetime-local" step="0.001" value={start} onChange={(event) => setStart(event.target.value)}
            className="mt-1 block min-h-11 w-full rounded border p-2" />
        </label>
        <label className="block">Venue
          <select value={venueId} onChange={(event) => setVenueId(event.target.value)} className="mt-1 block min-h-11 w-full rounded border p-2">
            <option value="">Select a venue</option>
            {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || !start || !venueId} onClick={() => schedule("scheduled")} className="min-h-11 rounded-full border px-4 disabled:opacity-50">Save schedule</button>
          <button type="button" disabled={busy || fixture.status === "postponed"} onClick={() => schedule("postponed")} className="min-h-11 rounded-full border px-4 disabled:opacity-50">Postpone</button>
          <button type="button" disabled={busy} onClick={() => schedule("cancelled")} className="min-h-11 rounded-full border border-red-500 px-4 text-red-700 disabled:opacity-50">Cancel fixture</button>
        </div>
        {scheduleMessage && <p role="status">{scheduleMessage}</p>}
      </div>
    </details>}
  </article>;
}
