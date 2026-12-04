"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { offlineDb } from "@/lib/offline-db";
import { useOnlineStatus } from "@/lib/use-online-status";

type Ticket = {
  registrationId: string;
  title: string;
  slug?: string;
  slotStart?: string;
  slotEnd?: string;
  venue: string;
  teamName?: string;
  shortCode: string;
  qrToken?: string;
  status: string;
  checkedIn: boolean;
  checkedInAt?: string;
  lastSyncedAt: string;
};

function time(value: string | undefined, timezone: string) {
  if (!value) return "Time to be confirmed";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function TicketList({ timezone }: { timezone: string }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ownerId, setOwnerId] = useState("");
  const online = useOnlineStatus();
  const [loading, setLoading] = useState(true);
  const [qr, setQr] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    async function showCached() {
      const owner = localStorage.getItem("aarohan26-ticket-owner") || "";
      if (!owner || !offlineDb) return false;
      const cached = await offlineDb.tickets.where("userId").equals(owner).toArray();
      if (active && cached.length) {
        setOwnerId(owner);
        setTickets(cached.map((ticket) => ticket.value as Ticket));
      }
      return Boolean(cached.length);
    }
    async function load() {
      if (!navigator.onLine) {
        await showCached();
        if (active) setLoading(false);
        return;
      }
      try {
        const response = await fetch("/api/tickets", { cache: "no-store" });
        if (!response.ok) throw new Error("Tickets need sign-in or a connection.");
        const data = (await response.json()) as { ownerId: string; tickets: Ticket[] };
        if (!active) return;
        setOwnerId(data.ownerId);
        localStorage.setItem("aarohan26-ticket-owner", data.ownerId);
        setTickets(data.tickets);
        if (offlineDb) {
          await offlineDb.tickets.bulkPut(
            data.tickets.map((ticket) => ({
              key: `${data.ownerId}:${ticket.registrationId}`,
              userId: data.ownerId,
              registrationId: ticket.registrationId,
              value: ticket,
              updatedAt: Date.now(),
            })),
          );
        }
      } catch {
        // Never show a previous account's ticket copy after an online request fails.
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function draw() {
      const styles = getComputedStyle(document.documentElement);
      const qrColor = {
        dark: styles.getPropertyValue("--ink").trim(),
        light: styles.getPropertyValue("--paper").trim(),
      };
      const results = await Promise.all(
        tickets.map(async (ticket) => {
          if (!ticket.qrToken || ticket.status !== "confirmed")
            return [ticket.registrationId, ""] as const;
          try {
            const value = await QRCode.toDataURL(`A26:${ticket.qrToken}`, {
              errorCorrectionLevel: "H",
              margin: 2,
              width: 240,
              color: qrColor,
            });
            return [ticket.registrationId, value] as const;
          } catch {
            return [ticket.registrationId, ""] as const;
          }
        }),
      );
      if (active) setQr(Object.fromEntries(results));
    }
    void draw();
    return () => {
      active = false;
    };
  }, [tickets]);

  if (loading && !tickets.length) return <p className="text-muted">Loading saved tickets…</p>;
  if (!tickets.length) {
    return (
      <div className="rounded-card bg-surface border p-6 text-center">
        <h2 className="font-bold">No tickets yet</h2>
        <p className="text-muted mt-1 text-sm">
          {online
            ? "Confirmed registrations will appear here."
            : "Connect once to sync confirmed tickets to this device."}
        </p>
        <Link
          className="text-accent mt-3 inline-flex min-h-11 items-center text-sm font-bold"
          href="/events"
        >
          Browse events
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {!online && (
        <p className="rounded-pill bg-offline-bg text-offline inline-flex min-h-9 items-center px-3 text-sm font-semibold">
          Offline · saved tickets
        </p>
      )}
      {tickets.map((ticket) => (
        <article
          key={ticket.registrationId}
          className="ticket-card rounded-card bg-tint overflow-hidden border"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-muted text-xs font-semibold uppercase">Aarohan26 ticket</p>
                <h3 className="mt-1 text-lg font-bold">{ticket.title}</h3>
                <p className="text-muted mt-1 text-sm">
                  {time(ticket.slotStart, timezone)}
                  {ticket.slotEnd ? ` – ${time(ticket.slotEnd, timezone)}` : ""}
                </p>
                <p className="text-muted mt-1 text-sm">
                  {ticket.venue}
                  {ticket.teamName ? ` · ${ticket.teamName}` : ""}
                </p>
              </div>
              <span
                className={`rounded-pill px-3 py-1 text-xs font-bold ${ticket.status === "void" ? "bg-live-bg text-live" : ticket.checkedIn ? "bg-success-bg text-success" : "bg-surface text-accent"}`}
              >
                {ticket.status === "void" ? "Void" : ticket.checkedIn ? "Checked in" : "Confirmed"}
              </span>
            </div>
          </div>
          <div className="ticket-perforation" aria-hidden="true" />
          <div className="p-4 text-center">
            {ticket.qrToken && ticket.status === "confirmed" ? (
              <>
                <div className="rounded-card bg-paper mx-auto flex size-[252px] max-w-full items-center justify-center p-2">
                  {qr[ticket.registrationId] ? (
                    // This QR is rendered from the opaque ticket token locally; it contains no profile data.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qr[ticket.registrationId]}
                      width="240"
                      height="240"
                      alt={`Offline ticket QR for ${ticket.title}`}
                    />
                  ) : (
                    <div
                      className="bg-panel size-[220px] animate-pulse rounded"
                      aria-label="Preparing QR code"
                    />
                  )}
                </div>
                <p className="mt-2 text-sm font-bold">
                  Turn your screen brightness up at check-in.
                </p>
                <p className="text-muted mt-1 text-sm">
                  Fallback code{" "}
                  <span className="font-bold tracking-widest">{ticket.shortCode}</span>
                </p>
                <p className="text-muted mt-2 text-xs">
                  {ticket.checkedIn && ticket.checkedInAt
                    ? `Checked in at ${time(ticket.checkedInAt, timezone)}`
                    : "Not checked in"}
                </p>
              </>
            ) : (
              <p className="text-live py-8 font-bold">This ticket is void and cannot be used.</p>
            )}
            <p className="text-muted mt-2 text-xs">
              Last synced{" "}
              {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(
                new Date(ticket.lastSyncedAt),
              )}
            </p>
          </div>
        </article>
      ))}
      {!ownerId && (
        <p className="text-muted text-center text-xs">
          Saved tickets remain available on this device when signed out.
        </p>
      )}
    </div>
  );
}
