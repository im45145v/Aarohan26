"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getPublicEnv } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

function subscribeStandalone(callback: () => void) {
  const query = window.matchMedia("(display-mode: standalone)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function getServerStandalone() {
  return false;
}

function fromBase64Url(value: string) {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export function PushOptIn({ eligible }: { eligible: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [announcementsEnabled, setAnnouncementsEnabled] = useState(true);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const standalone = useSyncExternalStore(subscribeStandalone, isStandalone, getServerStandalone);
  const vapidKey = getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const enabled = eligible && Boolean(vapidKey) && typeof Notification !== "undefined";

  useEffect(() => {
    let active = true;
    if (!enabled || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.ready.then(async (registration) => {
      const current = await registration.pushManager.getSubscription();
      if (!current) return;
      const response = await fetch("/api/push/subscriptions", { cache: "no-store" });
      if (!response.ok) return;
      const prefs = await response.json() as { subscribed: boolean; announcementsEnabled: boolean; remindersEnabled: boolean };
      if (active && prefs.subscribed) {
        setSubscribed(true);
        setAnnouncementsEnabled(prefs.announcementsEnabled);
        setRemindersEnabled(prefs.remindersEnabled);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [enabled]);

  if (!enabled) return null;
  if (!subscribed && !standalone) {
    return (
      <p className="text-muted mt-4 text-sm">
        Install Aarohan26 to your home screen to enable event notifications. You can still read updates in Inbox.
      </p>
    );
  }

  async function subscribe() {
    setBusy(true);
    setMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setMessage("Push notifications are not supported in this browser.");
        return;
      }
      if (Notification.permission === "denied") {
        setMessage("Notifications are blocked in browser settings.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("No problem. You can turn notifications on later.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: fromBase64Url(vapidKey!),
      });
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...subscription.toJSON(),
          announcementsEnabled,
          remindersEnabled,
        }),
      });
      if (!response.ok) throw new Error("Could not save your notification settings.");
      setSubscribed(true);
      setMessage("Notifications are on for announcements and reminders.");
    } catch {
      setMessage("Could not enable notifications. Try again when you have a connection.");
    } finally {
      setBusy(false);
    }
  }
  async function savePreference(kind: "announcements" | "reminders", checked: boolean) {
    const nextAnnouncements = kind === "announcements" ? checked : announcementsEnabled;
    const nextReminders = kind === "reminders" ? checked : remindersEnabled;
    setAnnouncementsEnabled(nextAnnouncements);
    setRemindersEnabled(nextReminders);
    if (!subscribed || !("serviceWorker" in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        setSubscribed(false);
        return;
      }
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...subscription.toJSON(),
          announcementsEnabled: nextAnnouncements,
          remindersEnabled: nextReminders,
        }),
      });
      if (!response.ok) throw new Error();
      setMessage("Notification settings saved.");
    } catch {
      setMessage("Could not save the notification settings.");
    }
  }
  return (
    <section className="rounded-card bg-tint mt-5 border p-4">
      <h3 className="font-bold">Stay in the loop</h3>
      <p className="text-muted mt-1 text-sm">
        Get important event updates and reminders. iPhone and iPad need the app installed to the Home Screen.
      </p>
      {!subscribed && <Button className="mt-3" size="sm" onClick={() => setSheetOpen(true)}>Set up notifications</Button>}
      {subscribed && (
        <fieldset className="mt-3 flex flex-wrap gap-4">
          <legend className="sr-only">Notification preferences</legend>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={announcementsEnabled}
              onChange={(event) => void savePreference("announcements", event.target.checked)}
              className="mr-2"
            />
            Announcements
          </label>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={remindersEnabled}
              onChange={(event) => void savePreference("reminders", event.target.checked)}
              className="mr-2"
            />
            Session reminders
          </label>
        </fieldset>
      )}
      {message && <p className="text-muted mt-2 text-sm" role="status">{message}</p>}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>Get event updates</SheetTitle>
            <SheetDescription>
              We’ll send important announcements and reminders for events you follow or have registered for. You can turn either type off in Me at any time. iPhone and iPad require Aarohan26 to be installed on the Home Screen.
            </SheetDescription>
          </SheetHeader>
          <SheetFooter>
            <Button onClick={() => void subscribe()} disabled={busy}>
              {busy ? "Setting up…" : "Enable notifications"}
            </Button>
            <SheetClose asChild><Button variant="secondary">Not now</Button></SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}
