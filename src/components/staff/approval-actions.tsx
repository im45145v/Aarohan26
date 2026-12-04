"use client";

import { useState } from "react";

export function ApprovalActions({ kind, id }: { kind: "team" | "registration"; id: string }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function decide(decision: "approve" | "reject") {
    if (decision === "reject" && note.trim().length < 3) {
      setMessage("Add a short reason before rejecting.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        kind === "team"
          ? `/api/teams/${id}/college-approval`
          : `/api/registrations/${id}/college-approval`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, ...(note.trim() ? { note: note.trim() } : {}) }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Decision could not be saved.");
      setMessage("Decision recorded. Refreshing…");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Decision could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <label className="block text-sm">
        Rejection note (required to reject)
        <textarea
          className="border-input-border bg-surface mt-1 min-h-20 w-full rounded-xl border p-3"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          className="bg-court-blue text-on-accent min-h-11 rounded-full px-4 text-sm font-bold"
          onClick={() => decide("approve")}
        >
          Approve
        </button>
        <button
          type="button"
          disabled={busy}
          className="border-hairline bg-surface min-h-11 rounded-full border px-4 text-sm font-bold"
          onClick={() => decide("reject")}
        >
          Reject
        </button>
      </div>
      {message && <p className="text-muted text-sm" role="status">{message}</p>}
    </div>
  );
}
