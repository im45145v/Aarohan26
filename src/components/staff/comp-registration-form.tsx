"use client";

import { useEffect, useState } from "react";

export function CompRegistrationForm({
  events,
  colleges,
}: {
  events: { id: string; title: string; participation?: "solo" | "team" }[];
  colleges: { id: string; name: string }[];
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [eventId, setEventId] = useState("");
  const [teamOptions, setTeamOptions] = useState<{
    eventId: string;
    teams: { id: string; name: string; members: number; maxMembers: number }[];
  } | null>(null);
  const selectedEvent = events.find((event) => event.id === eventId);
  const needsTeam = selectedEvent?.participation === "team";
  const teamsLoading = Boolean(needsTeam && teamOptions?.eventId !== eventId);
  const teams = teamOptions?.eventId === eventId ? teamOptions.teams : [];

  useEffect(() => {
    if (!needsTeam || !eventId || teamOptions?.eventId === eventId) return;
    const controller = new AbortController();
    fetch(`/api/staff/comp/teams?eventId=${encodeURIComponent(eventId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json() as { teams?: typeof teams; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not load eligible teams.");
        setTeamOptions({ eventId, teams: data.teams ?? [] });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setTeamOptions({ eventId, teams: [] });
        setMessage(error instanceof Error ? error.message : "Could not load eligible teams.");
      });
    return () => controller.abort();
  }, [eventId, needsTeam, teamOptions]);

  async function submit(form: FormData) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/comp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const data = await response.json() as { registrationId?: string; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not add this registration.");
      setMessage(`Comp registration confirmed (${data.registrationId}).`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add this registration.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form action={submit} className="rounded-card bg-tint mt-5 grid gap-3 border p-4 md:grid-cols-2">
      <h3 className="font-bold md:col-span-2">Add a comp registration</h3>
      <label className="text-sm font-semibold">Event
        <select name="eventId" required value={eventId} onChange={(event) => { setEventId(event.target.value); setMessage(""); }} className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3">
          <option value="">Choose an event</option>
          {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
        </select>
      </label>
      {needsTeam && (
        <label className="text-sm font-semibold">Confirmed team
          <select name="teamId" required disabled={teamsLoading || teams.length === 0} className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3">
            <option value="">{teamsLoading ? "Loading teams…" : "Choose a team"}</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name} ({team.members}/{team.maxMembers})
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="text-sm font-semibold">Participant email
        <input name="email" type="email" required maxLength={254} className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3" />
      </label>
      <label className="text-sm font-semibold">College (only if profile has none)
        <select name="collegeId" className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3">
          <option value="">Use participant profile</option>
          {colleges.map((college) => <option key={college.id} value={college.id}>{college.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold">Reason (required)
        <input name="reason" required minLength={5} maxLength={500} className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3" />
      </label>
      <button disabled={busy} className="bg-court-blue text-on-accent min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60 md:col-span-2">{busy ? "Adding…" : "Confirm comp registration"}</button>
      {message && <p className="text-sm" role="status">{message}</p>}
      <p className="text-muted text-xs md:col-span-2">The participant must have an account. Team comps add them to a confirmed team from the same college, subject to roster capacity.</p>
    </form>
  );
}
