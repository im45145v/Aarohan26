"use client";

import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { offlineDb } from "@/lib/offline-db";

type Fixture = { _id: string; status: string; sides?: { label: string; collegeId?: string }[]; score?: { sides?: number[] }; slot?: { start?: string } };
type Payload = { fixtures: Fixture[]; tally: { collegeId: string; gold: number; silver: number; bronze: number; points: number }[]; collegeNames: Record<string,string>; updatedAt: string };

export function ScoresExplorer() {
  const [tab, setTab] = useState("Live now");
  const [data, setData] = useState<Payload | null>(null);
  const [freshness, setFreshness] = useState("");

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/scores");
        if (!response.ok) throw new Error("Scores unavailable");
        const next = await response.json() as Payload;
        if (stopped) return;
        setData(next);
        setFreshness(`Updated just now`);
        await offlineDb?.catalog.put({ key: "scores", value: next, updatedAt: Date.now() });
      } catch {
        const cached = await offlineDb?.catalog.get("scores");
        if (!stopped && cached?.value) {
          setData(cached.value as Payload);
          setFreshness(`Offline - cached ${Math.max(1, Math.round((Date.now() - cached.updatedAt) / 60000))}m ago`);
        }
      }
    };
    load();
    const interval = window.setInterval(load, 20_000);
    return () => { stopped = true; window.clearInterval(interval); };
  }, []);

  const live = data?.fixtures.filter((fixture) => fixture.status === "live") ?? [];
  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Scores</h1>
        <p className="text-muted mt-1 text-xs">{freshness || "Loading fixtures..."}</p>
      </div>
      <div className="bg-tint flex rounded-full p-1" role="tablist">
        {["Live now", "Fixtures", "Brackets", "Medals"].map((name) => (
          <button key={name} onClick={() => setTab(name)} className={`min-h-10 flex-1 rounded-full px-2 text-sm ${tab === name ? "bg-white font-bold text-accent" : "text-muted"}`}>
            {name}
          </button>
        ))}
      </div>
      {tab === "Medals" ? (
        <div className="space-y-2">
          {(data?.tally ?? []).map((row, index) => (
            <article key={row.collegeId} className="flex items-center gap-3 rounded-lg border border-hairline bg-white p-4">
              <Trophy className="text-accent h-5 w-5" />
              <strong className="w-8">{index + 1}</strong>
              <span className="flex-1 font-bold">{data?.collegeNames[row.collegeId] ?? row.collegeId}</span>
              <span className="text-muted text-xs">{row.gold}G · {row.silver}S · {row.bronze}B · {row.points} pts</span>
            </article>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {(tab === "Live now" ? live : data?.fixtures ?? []).map((fixture) => (
            <article key={fixture._id} className="rounded-lg border border-hairline bg-white p-4">
              <div className="mb-2 flex justify-between text-xs">
                <span className={fixture.status === "live" ? "font-bold text-live" : "text-muted"}>{fixture.status === "live" ? "LIVE" : fixture.status.toUpperCase()}</span>
                <a className="text-accent font-semibold" href="/map">Show on map</a>
              </div>
              <div className="flex items-center justify-between gap-3">
                <strong>{fixture.sides?.[0]?.label ?? "TBD"}</strong>
                <span className="tabular-nums font-bold">{fixture.score?.sides?.[0] ?? "-"} : {fixture.score?.sides?.[1] ?? "-"}</span>
                <strong>{fixture.sides?.[1]?.label ?? "TBD"}</strong>
              </div>
            </article>
          ))}
          {!data && <p className="text-muted text-sm">No cached scores available.</p>}
        </div>
      )}
    </section>
  );
}
