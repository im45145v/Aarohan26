"use client";

import { useSyncExternalStore } from "react";

import { getNow } from "@/lib/clock";

const MINUTE = 60_000;

function subscribe(callback: () => void) {
  const id = window.setInterval(callback, 1000);
  return () => window.clearInterval(id);
}

/**
 * The event clock for client components: real time, or ?mockNow when allowed. Ticks once a
 * minute. Returns null during server render and hydration so markup never mismatches.
 */
export function useNow(allowMockNow: boolean): Date | null {
  const minute = useSyncExternalStore(
    subscribe,
    () => Math.floor(getNow({ allowMockNow }).getTime() / MINUTE),
    () => null,
  );
  return minute === null ? null : new Date(minute * MINUTE);
}
