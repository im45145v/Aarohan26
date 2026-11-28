"use client";

import QrScanner from "qr-scanner";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, CircleX, ScanLine } from "lucide-react";
import { offlineDb, type CachedScanQueueItem } from "@/lib/offline-db";
import { extractTicketToken, hashTicketToken, resolveManifestScan, type ManifestEntry } from "@/lib/checkin";
import { useOnlineStatus } from "@/lib/use-online-status";
import { Button } from "@/components/ui/button";

type EventOption = { id: string; title: string };
type Manifest = {
  version: string;
  generatedAt: string;
  expiresAt: string;
  entries: ManifestEntry[];
};
type ResultCard = {
  kind: "valid" | "duplicate" | "wrong_event" | "void" | "unknown";
  entry?: ManifestEntry;
  name?: string;
  event?: string;
  team?: string;
  teamProgress?: number;
  teamTotal?: number;
  checkedInAt?: string;
  gate?: string;
};
type BarcodeDetectorLike = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const labelByResult: Record<ResultCard["kind"], string> = {
  valid: "Valid ticket · first scan",
  duplicate: "Already checked in",
  wrong_event: "Wrong event",
  void: "Void ticket",
  unknown: "Ticket not found",
};

function bytes() {
  return crypto.randomUUID();
}

export function Scanner({ userId, events }: { userId: string; events: EventOption[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>(events.map((event) => event.id));
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.id || "");
  const [gate, setGate] = useState("");
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [queue, setQueue] = useState<CachedScanQueueItem[]>([]);
  const [result, setResult] = useState<ResultCard | null>(null);
  const [search, setSearch] = useState("");
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active">("idle");
  const [message, setMessage] = useState("");
  const online = useOnlineStatus();
  const [retryMs, setRetryMs] = useState(1000);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scannerRef = useRef<QrScanner | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const lastScanAtRef = useRef(0);

  const chosenEvents = useMemo(() => events.filter((event) => selectedIds.includes(event.id)), [events, selectedIds]);
  const currentEntries = manifest?.entries.filter((entry) => entry.eventId === selectedEventId) || [];
  const searchResults = search.trim().length >= 2
    ? currentEntries.filter((entry) =>
        `${entry.displayName} ${entry.shortCode}`.toLowerCase().includes(search.trim().toLowerCase()),
      ).slice(0, 10)
    : [];
  const waiting = queue.filter((item) => !item.synced).length;

  useEffect(() => {
    let active = true;
    async function loadLocal() {
      const previousOwner = localStorage.getItem("aarohan26-scan-owner");
      const db = offlineDb;
      if (previousOwner && previousOwner !== userId && db) {
        await db.transaction("rw", db.scanManifest, db.scanQueue, async () => {
          await Promise.all([
            db.scanManifest.where("userId").equals(previousOwner).delete(),
            db.scanQueue.where("userId").equals(previousOwner).delete(),
          ]);
        });
      }
      localStorage.setItem("aarohan26-scan-owner", userId);
      if (!offlineDb) return;
      const cached = await offlineDb.scanManifest.get(userId);
      if (cached && active) {
        const value = cached.value as Manifest;
        if (new Date(value.expiresAt).getTime() > Date.now()) setManifest(value);
        else await offlineDb.scanManifest.delete(userId);
      }
      const items = await offlineDb.scanQueue.where("userId").equals(userId).toArray();
      if (active) setQueue(items);
    }
    void loadLocal();
    return () => {
      active = false;
    };
  }, [userId]);

  const stopCamera = useCallback(() => {
    if (scanLoopRef.current !== null) cancelAnimationFrame(scanLoopRef.current);
    scanLoopRef.current = null;
    scannerRef.current?.stop();
    scannerRef.current?.destroy();
    scannerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState("idle");
  }, []);

  const enqueueScan = useCallback(async (input: {
    entry?: ManifestEntry;
    token?: string;
    method: "qr" | "manual";
    initial: ResultCard["kind"];
    eventId: string;
    shortCode?: string;
  }) => {
    if (!gate.trim()) {
      setMessage("Enter a gate or court label before scanning.");
      return;
    }
    const now = new Date();
    const item: CachedScanQueueItem = {
      key: bytes(),
      userId,
      eventId: input.eventId,
      registrationId: input.entry?.registrationId,
      ticketToken: input.token,
      shortCode: input.shortCode || input.entry?.shortCode,
      gate: gate.trim(),
      method: input.method,
      scannedAt: now.toISOString(),
      synced: false,
    };
    if (offlineDb) await offlineDb.scanQueue.put(item);
    setQueue((current) => [...current.filter((row) => row.key !== item.key), item]);
    setSearch("");
    setResult(input.entry ? {
      kind: input.initial,
      entry: input.entry,
      checkedInAt: input.entry.checkedInAt,
      gate: input.entry.gate,
    } : { kind: input.initial });
    if (input.initial === "valid" && input.entry && manifest) {
      const updated: Manifest = {
        ...manifest,
        entries: manifest.entries.map((entry) =>
          entry.registrationId === input.entry?.registrationId
            ? { ...entry, checkedInAt: now.toISOString(), gate: gate.trim() }
            : entry,
        ),
      };
      setManifest(updated);
      await offlineDb?.scanManifest.put({ key: userId, userId, value: updated, updatedAt: Date.now() });
    }
    if ("vibrate" in navigator) navigator.vibrate(input.initial === "valid" ? [80] : [30, 40, 30]);
  }, [gate, manifest, userId]);

  const readQr = useCallback(async (value: string) => {
    const token = extractTicketToken(value);
    if (!token || !manifest || !selectedEventId) {
      setResult({ kind: "unknown" });
      return;
    }
    const tokenHash = await hashTicketToken(token);
    const active = manifest.entries.filter((entry) => entry.status === "confirmed");
    const voidHashes = manifest.entries.filter((entry) => entry.status === "void").map((entry) => entry.tokenHash);
    const decision = resolveManifestScan(tokenHash, active, voidHashes, selectedEventId);
    const entry = "entry" in decision ? decision.entry : undefined;
    const eventId = decision.kind === "void" && entry ? entry.eventId : selectedEventId;
    await enqueueScan({
      ...(entry ? { entry } : {}),
      token,
      method: "qr",
      initial: decision.kind,
      eventId,
    });
  }, [enqueueScan, manifest, selectedEventId]);

  const syncPending = useCallback(async () => {
    if (!navigator.onLine || !offlineDb) return;
    const pending = await offlineDb.scanQueue.where("userId").equals(userId).filter((item) => !item.synced).limit(100).toArray();
    if (!pending.length) return;
    const response = await fetch("/api/scan/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scans: pending.map((item) => ({
          clientScanId: item.key,
          eventId: item.eventId,
          registrationId: item.registrationId,
          ticketToken: item.ticketToken,
          shortCode: item.shortCode,
          gate: item.gate,
          method: item.method,
          scannedAt: item.scannedAt,
        })),
      }),
    });
    if (response.status === 403) {
      await offlineDb.scanManifest.delete(userId);
      setManifest(null);
      setMessage("Your scanner access changed. Download a fresh event list or ask an organiser.");
      throw new Error("Scanner permission was revoked.");
    }
    if (!response.ok) throw new Error("Scans could not sync. They remain saved on this device.");
    const data = await response.json() as { results: { clientScanId: string; result: string; checkedInAt?: string; gate?: string }[] };
    const results = new Map(data.results.map((row) => [row.clientScanId, row]));
    for (const item of pending) {
      const remote = results.get(item.key);
      if (remote) await offlineDb.scanQueue.update(item.key, { synced: true });
    }
    setQueue(await offlineDb.scanQueue.where("userId").equals(userId).toArray());
    setRetryMs(1000);
  }, [userId]);

  useEffect(() => {
    if (!online || waiting === 0) return;
    const timer = window.setTimeout(() => {
      void syncPending().catch(() => setRetryMs((current) => Math.min(current * 2, 60_000)));
    }, retryMs);
    return () => window.clearTimeout(timer);
  }, [online, retryMs, syncPending, waiting]);

  async function downloadManifest() {
    if (!selectedIds.length) {
      setMessage("Choose at least one event.");
      return;
    }
    setMessage("");
    try {
      const response = await fetch(`/api/scan/manifest?eventIds=${encodeURIComponent(selectedIds.join(","))}`, { cache: "no-store" });
      if (response.status === 403) {
        await offlineDb?.scanManifest.delete(userId);
        setManifest(null);
        throw new Error("Your event grant no longer allows this scanner list.");
      }
      if (!response.ok) throw new Error("Connect to download the event list.");
      const value = await response.json() as Manifest;
      setManifest(value);
      await offlineDb?.scanManifest.put({ key: userId, userId, value, updatedAt: Date.now() });
      setMessage(`Event list saved until ${new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(value.expiresAt))}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not download the event list.");
    }
  }

  async function startCamera() {
    if (!manifest || !selectedEventId) {
      setMessage("Download the event list before scanning.");
      return;
    }
    setCameraState("starting");
    setMessage("Allow camera access to scan tickets.");
    try {
      const video = videoRef.current;
      if (!video) throw new Error("Camera preview is unavailable.");
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      if (Detector && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();
        const detector = new Detector({ formats: ["qr_code"] });
        setCameraState("active");
        setMessage("Point the camera at the ticket QR.");
        const scanFrame = async () => {
          if (!videoRef.current || streamRef.current !== stream) return;
          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Date.now() - lastScanAtRef.current > 900) {
            try {
              const found = await detector.detect(video);
              if (found[0]?.rawValue) {
                lastScanAtRef.current = Date.now();
                await readQr(found[0].rawValue);
                stopCamera();
                return;
              }
            } catch {
              // Keep the camera open and retry on the next animation frame.
            }
          }
          scanLoopRef.current = requestAnimationFrame(() => void scanFrame());
        };
        scanLoopRef.current = requestAnimationFrame(() => void scanFrame());
      } else {
        const scanner = new QrScanner(video, (value) => {
          void readQr(value.data);
          stopCamera();
        }, { preferredCamera: "environment", highlightScanRegion: true });
        scannerRef.current = scanner;
        await scanner.start();
        setCameraState("active");
        setMessage("Point the camera at the ticket QR.");
      }
    } catch {
      stopCamera();
      setMessage("Camera access did not start. Check browser permission or use manual lookup.");
    }
  }

  function toggleEvent(id: string) {
    if (selectedIds.includes(id)) {
      const remaining = selectedIds.filter((value) => value !== id);
      setSelectedIds(remaining);
      if (selectedEventId === id) setSelectedEventId(remaining[0] || "");
    } else {
      setSelectedIds([...selectedIds, id]);
      setSelectedEventId(id);
    }
    setManifest(null);
  }

  if (!events.length) return <p className="text-muted rounded-card bg-surface border p-4">No event scanner grants are assigned to your account.</p>;

  return (
    <div className="space-y-4">
      <section className="rounded-card bg-surface border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold">Offline scanner</h2>
            <p className="text-muted mt-1 text-sm">Download the valid ticket list before going offline. Lists expire after 24 hours.</p>
          </div>
          <span className={`rounded-pill px-3 py-1 text-sm font-semibold ${online ? "bg-success-bg text-success" : "bg-offline-bg text-offline"}`}>
            {online ? "Online" : "Offline"}
          </span>
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm font-bold">Events you can scan</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {events.map((event) => (
              <label key={event.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={selectedIds.includes(event.id)} onChange={() => toggleEvent(event.id)} />
                {event.title}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 block text-sm font-semibold">Current event
          <select value={selectedEventId} onChange={(event) => setSelectedEventId(event.target.value)} className="rounded-card bg-panel mt-1 min-h-11 w-full px-3">
            {chosenEvents.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
          </select>
        </label>
        <label className="mt-3 block text-sm font-semibold">Gate / court
          <input value={gate} onChange={(event) => setGate(event.target.value)} maxLength={80} placeholder="e.g. Main gate" className="rounded-card bg-panel mt-1 min-h-11 w-full px-3" />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void downloadManifest()} disabled={!online}>Download event list</Button>
          <Button size="sm" variant="secondary" onClick={() => void startCamera()} disabled={cameraState !== "idle" || !manifest}>
            <ScanLine className="size-4" /> {cameraState === "starting" ? "Opening camera…" : "Scan QR"}
          </Button>
          {cameraState !== "idle" && <Button size="sm" variant="secondary" onClick={stopCamera}>Stop camera</Button>}
        </div>
        {manifest && (
          <p className="text-muted mt-2 text-xs">
            List {manifest.version} · downloaded {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(manifest.generatedAt))}
          </p>
        )}
        {message && <p className="text-muted mt-2 text-sm" role="status">{message}</p>}
      </section>

      <video ref={videoRef} className={`rounded-card bg-black w-full max-h-[360px] ${cameraState === "idle" ? "hidden" : ""}`} playsInline muted aria-label="Camera ticket scanner" />

      <section className="rounded-card bg-surface border p-4">
        <h3 className="font-bold">Manual lookup</h3>
        <label className="sr-only" htmlFor="manual-lookup">Find attendee by name or ticket code</label>
        <input
          id="manual-lookup"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          disabled={!manifest}
          placeholder={manifest ? "Search name or short code" : "Download the event list first"}
          className="rounded-card bg-panel mt-2 min-h-11 w-full px-3"
        />
        {searchResults.map((entry) => (
          <button
            key={entry.registrationId}
            className="border-hairline hover:bg-tint flex min-h-11 w-full items-center justify-between border-b py-2 text-left text-sm"
            onClick={() => void enqueueScan({ entry, method: "manual", initial: entry.status === "void" ? "void" : entry.checkedInAt ? "duplicate" : "valid", eventId: entry.eventId, shortCode: entry.shortCode })}
          >
            <span>{entry.displayName} · {entry.college}</span><span className="font-bold">{entry.shortCode}</span>
          </button>
        ))}
        {manifest && !searchResults.length && search.trim().length >= 2 && <p className="text-muted py-2 text-sm">No matching attendee in this event list.</p>}
      </section>

      <section className={`rounded-card border p-5 text-center ${result?.kind === "valid" ? "bg-success-bg border-success" : result?.kind === "duplicate" || result?.kind === "wrong_event" ? "bg-featured/20 border-featured" : "bg-live-bg border-live"}`} aria-live="assertive">
        {result?.kind === "valid" ? <CheckCircle2 className="text-success mx-auto size-9" /> :
          result?.kind === "duplicate" || result?.kind === "wrong_event" ? <CircleAlert className="text-featured mx-auto size-9" /> :
            <CircleX className="text-live mx-auto size-9" />}
        <h3 className="mt-2 text-lg font-bold">{result ? labelByResult[result.kind] : "Ready to check in"}</h3>
        {result?.entry && (
          <div className="mt-2 text-sm">
            <p className="font-bold">{result.entry.displayName} · {result.entry.college}</p>
            <p>{result.entry.eventTitle}{result.entry.teamName ? ` · ${result.entry.teamName}` : ""}</p>
            <p className="text-muted mt-1">Code {result.entry.shortCode}</p>
          </div>
        )}
        {result?.name && <p className="mt-2 font-bold">{result.name}</p>}
        {result?.event && <p className="text-sm">{result.event}{result.team ? ` · ${result.team}` : ""}</p>}
        {result?.teamTotal !== undefined && <p className="text-muted mt-1 text-sm">Team checked in: {result.teamProgress} of {result.teamTotal}</p>}
        {result?.checkedInAt && <p className="text-muted mt-1 text-sm">Already scanned at {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(result.checkedInAt))}{result.gate ? ` · ${result.gate}` : ""}</p>}
      </section>

      <p className="text-muted text-sm" role="status">
        {waiting > 0 ? `${waiting} scan${waiting === 1 ? "" : "s"} waiting to sync` : "Synced"} · {queue.length ? `last activity ${new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(queue[queue.length - 1].scannedAt))}` : "no scans yet"}
      </p>
    </div>
  );
}
