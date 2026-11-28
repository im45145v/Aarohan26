"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export function OfflinePill() {
  const online = useOnline();
  if (online) return null;
  return (
    <span
      role="status"
      className="bg-offline-bg text-offline inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
    >
      <WifiOff className="size-3.5" aria-hidden="true" />
      Offline
    </span>
  );
}
