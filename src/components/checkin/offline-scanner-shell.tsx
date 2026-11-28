"use client";

import { useEffect, useState } from "react";
import { offlineDb } from "@/lib/offline-db";
import { Scanner } from "@/components/checkin/scanner";
import type { ManifestEntry } from "@/lib/checkin";

type CachedManifest = { expiresAt: string; entries: ManifestEntry[] };

export function OfflineScannerShell() {
  const [scanner, setScanner] = useState<{ userId: string; events: { id: string; title: string }[] } | null>(null);
  const [message, setMessage] = useState("Loading the saved scanner manifest…");

  useEffect(() => {
    let active = true;
    async function load() {
      const userId = localStorage.getItem("aarohan26-scan-owner") || "";
      const cached = userId && offlineDb ? await offlineDb.scanManifest.get(userId) : undefined;
      const manifest = cached?.value as CachedManifest | undefined;
      if (!userId || !manifest || !Array.isArray(manifest.entries)) {
        if (active) setMessage("Sign in online and download an event manifest before using the scanner offline.");
        return;
      }
      if (new Date(manifest.expiresAt).getTime() <= Date.now()) {
        if (active) setMessage("The saved scanner manifest has expired. Connect and refresh it before scanning.");
        return;
      }
      const events = [...new Map(manifest.entries.map((entry) => [
        entry.eventId,
        { id: entry.eventId, title: entry.eventTitle },
      ])).values()];
      if (!events.length) {
        if (active) setMessage("No event entries are available in the saved scanner manifest.");
        return;
      }
      if (active) setScanner({ userId, events });
    }
    void load();
    return () => { active = false; };
  }, []);

  if (!scanner) return <p className="text-muted rounded-card bg-surface border p-4">{message}</p>;
  return <Scanner userId={scanner.userId} events={scanner.events} />;
}
