"use client";

import { useMemo, useState } from "react";

type ConfigRecord = Record<string, unknown> & { _id: string };
export type AdminConfig = {
  colleges: ConfigRecord[];
  sports: ConfigRecord[];
  venues: ConfigRecord[];
  events: ConfigRecord[];
  fest: ConfigRecord | null;
};
type Kind = "college" | "sport" | "venue" | "event" | "fest";
const sections: { kind: Kind; label: string; key?: keyof AdminConfig }[] = [
  { kind: "college", label: "Colleges", key: "colleges" },
  { kind: "sport", label: "Sports", key: "sports" },
  { kind: "venue", label: "Venues", key: "venues" },
  { kind: "event", label: "Events", key: "events" },
  { kind: "fest", label: "Fest settings" },
];

function label(row: ConfigRecord) {
  return String(row.title || row.name || row.slug || row._id);
}

function newData(kind: Kind, current: AdminConfig): ConfigRecord {
  const date = new Date().toISOString();
  if (kind === "college") return { _id: "", name: "", shortName: "", slug: "", city: "To be announced", logoPath: "", isHost: false, registrationEnabled: false };
  if (kind === "sport") return { _id: "", name: "", slug: "", iconKey: "trophy", colorKey: "sport-default" };
  if (kind === "venue") return { _id: "", name: "", slug: "", kind: "court", notes: "", mapPoint: { x: 50, y: 50 } };
  if (kind === "fest") return current.fest || { _id: "fest", name: "", organiserName: "", timezone: "Asia/Kolkata", startDate: date, endDate: date, hostCollegeId: current.colleges[0]?._id || "", medalPoints: { gold: 3, silver: 2, bronze: 1 }, gstRateBps: undefined, chatDmsEnabled: false };
  return {
    _id: "",
    sportId: current.sports[0]?._id || "",
    title: "",
    slug: "",
    category: "mixed",
    participation: "solo",
    feePaise: 79900,
    feeUnit: "per_person",
    capacity: undefined,
    regOpenAt: "",
    regCloseAt: "",
    collegeApproval: false,
    requiredProfileFields: [],
    eligibility: { colleges: [], programmes: [] },
    slots: [],
    description: "",
    rules: "To be announced.",
    status: "draft",
    featured: false,
  };
}

export function ConfigEditor({ initial }: { initial: AdminConfig }) {
  const [config, setConfig] = useState(initial);
  const [kind, setKind] = useState<Kind>("college");
  const [selectedId, setSelectedId] = useState("");
  const [text, setText] = useState(() => JSON.stringify(newData("college", initial), null, 2));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const section = sections.find((item) => item.kind === kind)!;
  const records = useMemo(() => section.key ? config[section.key] as ConfigRecord[] : [], [config, section.key]);

  function chooseKind(next: Kind) {
    setKind(next);
    setSelectedId("");
    setText(JSON.stringify(newData(next, config), null, 2));
    setMessage("");
  }

  function chooseRecord(id: string) {
    setSelectedId(id);
    const record = records.find((row) => row._id === id) || newData(kind, config);
    const editable = Object.fromEntries(Object.entries(record).filter(([key]) => key !== "_id"));
    setText(JSON.stringify(editable, null, 2));
    setMessage("");
  }

  async function refresh() {
    const response = await fetch("/api/staff/config", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not reload configuration.");
    setConfig(await response.json() as AdminConfig);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const data = JSON.parse(text) as Record<string, unknown>;
      const response = await fetch("/api/staff/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, ...(kind === "fest" ? {} : selectedId ? { id: selectedId } : {}), data }),
      });
      const result = await response.json() as { id?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not save.");
      await refresh();
      if (kind !== "fest") setSelectedId(result.id || "");
      setMessage("Saved and audit logged.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Check the JSON and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-[240px_1fr]">
      <nav aria-label="Configuration types" className="rounded-card bg-surface border-hairline flex gap-2 overflow-x-auto border p-2 lg:flex-col">
        {sections.map((item) => (
          <button key={item.kind} type="button" onClick={() => chooseKind(item.kind)} className={`min-h-11 shrink-0 rounded-full px-3 text-left text-sm font-semibold ${kind === item.kind ? "bg-tint text-accent" : ""}`}>
            {item.label}
          </button>
        ))}
      </nav>
      <div className="rounded-card bg-surface border-hairline min-w-0 border p-4">
        {kind !== "fest" && (
          <label className="mb-3 block text-sm font-semibold">
            Existing {section.label.toLowerCase()} (choose to edit, or keep “New record”)
            <select value={selectedId} onChange={(event) => chooseRecord(event.target.value)} className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-lg border px-3">
              <option value="">New record</option>
              {records.map((record) => <option key={record._id} value={record._id}>{label(record)}</option>)}
            </select>
          </label>
        )}
        {kind === "event" && (
          <p className="text-muted mb-3 text-sm">Prices use integer paise. Times must be ISO dates. Required fields, eligibility, team payment, capacity, registration windows, college approval and one or more slots are validated.</p>
        )}
        <label className="block text-sm font-semibold">
          {section.label} JSON
          <textarea value={text} onChange={(event) => setText(event.target.value)} rows={kind === "event" ? 28 : 18} spellCheck={false} className="border-input-border bg-panel mt-1 min-h-72 w-full rounded-xl border p-3 font-mono text-xs leading-5" />
        </label>
        <button type="button" onClick={() => void save()} disabled={busy} className="bg-court-blue text-on-accent mt-3 min-h-11 rounded-full px-5 text-sm font-bold disabled:opacity-60">
          {busy ? "Saving…" : selectedId || kind === "fest" && config.fest ? "Save changes" : "Create"}
        </button>
        {message && <p className="text-muted mt-3 text-sm" role="status">{message}</p>}
      </div>
    </div>
  );
}
