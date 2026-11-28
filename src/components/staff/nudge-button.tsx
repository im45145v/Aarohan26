"use client";

import { useState } from "react";

export function NudgeButton({
  targetType,
  targetId,
  template,
}: {
  targetType: "team" | "registration";
  targetId: string;
  template: "complete_payment" | "complete_profile" | "confirm_roster";
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/poc/nudge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId, template }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not send this nudge.");
      setMessage("Nudge sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send this nudge.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="text-accent min-h-11 font-semibold underline-offset-2 hover:underline disabled:opacity-60"
        onClick={() => void send()}
        disabled={busy}
      >
        {busy ? "Sending…" : "Nudge"}
      </button>
      {message && <span className="text-muted text-xs" role="status">{message}</span>}
    </span>
  );
}
