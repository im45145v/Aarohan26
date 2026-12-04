"use client";

import { useState } from "react";

export function EventContentForm({
  event,
}: {
  event: { id: string; description: string; rules: string; status: string };
}) {
  const [description, setDescription] = useState(event.description);
  const [rules, setRules] = useState(event.rules);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(closeRegistration = false) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/staff/events/${event.id}/content`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description,
          rules,
          ...(closeRegistration ? { closeRegistration: true } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save event content.");
      setMessage(closeRegistration ? "Registration closed and content saved." : "Content saved.");
      if (closeRegistration) window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save event content.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-card bg-surface border-hairline space-y-4 border p-4">
      <h2 className="font-bold">Event content</h2>
      <label className="block text-sm font-medium">
        Description
        <textarea
          className="border-input-border mt-1 min-h-28 w-full rounded-xl border p-3"
          value={description}
          maxLength={5000}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Rules
        <textarea
          className="border-input-border mt-1 min-h-36 w-full rounded-xl border p-3"
          value={rules}
          maxLength={10_000}
          onChange={(event) => setRules(event.target.value)}
        />
      </label>
      <p className="text-muted text-xs">
        Fees, capacity, college approval and schedule slots are controlled by an admin.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="bg-court-blue text-on-accent min-h-11 rounded-full px-4 text-sm font-bold"
          disabled={busy}
          onClick={() => save()}
        >
          Save content
        </button>
        {event.status !== "closed" && (
          <button
            type="button"
            className="border-hairline bg-surface min-h-11 rounded-full border px-4 text-sm font-bold"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Close registration for this event now?"))
                void save(true);
            }}
          >
            Close registration early
          </button>
        )}
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}
