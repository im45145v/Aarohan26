"use client";

import { useEffect, useState } from "react";

type Report = {
  id: string;
  messageId: string;
  channelId: string;
  channel?: string;
  author?: string;
  body: string;
  reason: string;
  createdAt: string;
};

export function ModerationQueue() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch("/api/staff/moderation", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load reports.");
        const data = await response.json() as { reports: Report[] };
        setReports(data.reports);
      })
      .catch(() => setError("Reports are unavailable."));
  }, []);
  async function remove(messageId: string) {
    const response = await fetch("/api/chat/moderation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "delete", messageId }),
    });
    if (!response.ok) setError("Could not remove this message.");
    else setReports((items) => items.filter((item) => item.messageId !== messageId));
  }
  if (error) return <p role="alert">{error}</p>;
  if (!reports.length) return <p className="text-muted text-sm">No open reports.</p>;
  return (
    <div className="space-y-3">
      {reports.map((report) => (
        <article key={report.id} className="rounded-card bg-surface border p-4">
          <p className="text-muted text-xs">{report.channel} · {report.author}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{report.body}</p>
          <p className="text-muted mt-2 text-sm">Reported: {report.reason}</p>
          <button type="button" className="text-accent mt-2 min-h-11 text-sm font-bold" onClick={() => void remove(report.messageId)}>Remove message</button>
        </article>
      ))}
    </div>
  );
}
