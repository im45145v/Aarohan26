"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { syncSelection } from "@/app/(app)/selection/actions";
import {
  previewSelection,
  type RegistrationActionResult,
} from "@/app/(app)/events/registration-actions";
import type { CatalogEvent } from "@/server/events";
import { RegisterButton } from "./register-button";
import { MissingFields } from "./missing-fields";

type Item = { id: string; slug: string; title: string };
const key = "aarohan26:selection";
const signal = "aarohan26-selection";
const empty = "[]";
let memory = empty;
let syncQueue: Promise<void> = Promise.resolve();
function enqueue(work: () => Promise<void>) {
  syncQueue = syncQueue.then(work).catch(() => {
    toast.error("Selection is saved locally; connect to sync it.");
  });
}
function snapshot() {
  try {
    return localStorage.getItem(key) ?? memory;
  } catch {
    return memory;
  }
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(signal, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(signal, listener);
  };
}
function read(value: string): Item[] {
  try {
    const data: unknown = JSON.parse(value);
    return Array.isArray(data)
      ? data
          .filter(
            (item): item is Item =>
              typeof item === "object" &&
              item !== null &&
              typeof item.id === "string" &&
              /^[a-f\d]{24}$/i.test(item.id) &&
              typeof item.slug === "string" &&
              /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug) &&
              typeof item.title === "string",
          )
          .slice(0, 100)
      : [];
  } catch {
    return [];
  }
}
function save(items: Item[]) {
  memory = JSON.stringify(items);
  try {
    localStorage.setItem(key, memory);
  } catch {
    toast.error("Your browser could not save this selection on your device.");
  }
  window.dispatchEvent(new Event(signal));
}
function useSelection() {
  return read(useSyncExternalStore(subscribe, snapshot, () => empty));
}
function change(kind: "add" | "remove", item: Item) {
  try {
    const items = read(snapshot());
    const next =
      kind === "add"
        ? [...items.filter((current) => current.id !== item.id), item]
        : items.filter((current) => current.id !== item.id);
    save(next);
    enqueue(async () => {
      await syncSelection({ kind, ids: [item.id] });
    });
  } catch {
    toast.error("Selection saved locally; connect to sync it.");
  }
}
export function SelectionButton({ item }: { item: Item }) {
  const items = useSelection();
  const selected = items.some((current) => current.id === item.id);
  return (
    <Button variant="secondary" size="sm" onClick={() => change(selected ? "remove" : "add", item)}>
      {selected ? "Remove from selection" : "Add to selection"}
    </Button>
  );
}
export function SelectionBar() {
  const items = useSelection();
  const pathname = usePathname();
  useEffect(() => {
    let active = true;
    const local = read(snapshot());
    enqueue(async () => {
      const remote = await syncSelection({ kind: "merge", ids: local.map((item) => item.id) });
      if (active && remote && snapshot() === JSON.stringify(local)) save(remote);
    });
    return () => {
      active = false;
    };
  }, [pathname]);
  if (!items.length) return null;
  return (
    <div className="rounded-pill bg-surface shadow-float fixed inset-x-4 bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+8px)] z-30 mx-auto max-w-md border px-4 py-2 lg:bottom-4">
      <Link
        href="/selection"
        className="text-accent flex min-h-11 items-center justify-between font-bold"
      >
        <span>My selection</span>
        <span>
          {items.length} {items.length === 1 ? "event" : "events"} →
        </span>
      </Link>
    </div>
  );
}
export function SelectionList() {
  const items = useSelection();
  if (!items.length)
    return <p className="text-muted mt-4">Nothing selected yet. Browse events to get started.</p>;
  return (
    <div className="mt-4 space-y-3">
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-card bg-surface flex items-center justify-between gap-3 border p-4"
        >
          <Link className="text-accent font-bold" href={`/events/${item.slug}`}>
            {item.title}
          </Link>
          <Button variant="secondary" size="sm" onClick={() => change("remove", item)}>
            Remove
          </Button>
        </div>
      ))}
    </div>
  );
}
export function SelectionReview({ events }: { events: CatalogEvent[] }) {
  const items = useSelection();
  const signature = items
    .map((item) => item.id)
    .sort()
    .join(",");
  const [reviewed, setReviewed] = useState("");
  const [result, setResult] = useState<RegistrationActionResult>({});
  const [pending, start] = useTransition();
  function review() {
    const ids = items.map((item) => item.id);
    start(async () => {
      const response = await previewSelection(ids);
      setResult(response);
      setReviewed(signature);
    });
  }
  if (!items.length) return null;
  return (
    <section className="rounded-card bg-surface mt-4 space-y-3 border p-4">
      <h3 className="font-bold">Review your picks</h3>
      <p className="text-muted text-sm">
        We&apos;ll ask for any required details once for your selection.
      </p>
      <Button size="sm" disabled={pending} onClick={review}>
        Review selection
      </Button>
      {reviewed === signature && (
        <>
          {result.message && (
            <p role="alert" className="text-error text-sm">
              {result.message}
            </p>
          )}
          {result.blocked?.map((message) => (
            <p key={message} className="text-muted text-sm">
              {message}
            </p>
          ))}
          {result.warnings?.map((warning) => (
            <p key={warning} role="status" className="text-offline text-sm">
              {warning}
            </p>
          ))}
          {!!result.missing?.length && (
            <MissingFields
              missing={result.missing}
              eventId={items.map((item) => item.id)}
              colleges={result.colleges ?? []}
              needsTerms={!!result.needsTerms}
              onSaved={review}
            />
          )}
          {result.ok &&
            events
              .filter((event) => items.some((item) => item.id === event.id))
              .map((event) => (
                <div key={event.id} className="border-t pt-3">
                  <p className="mb-2 font-semibold">{event.title}</p>
                  <RegisterButton
                    state={event.registrationState}
                    eventId={event.id}
                    eventSlug={event.slug}
                    participation={event.participation}
                    feeLabel={event.feeLabel}
                  />
                </div>
              ))}
        </>
      )}
    </section>
  );
}
