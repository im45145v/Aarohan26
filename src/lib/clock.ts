import { getServerEnv } from "@/lib/env";
import { nextDate, startOfZonedDay } from "@/lib/time";

export type Phase = "teaser" | "pre" | "live" | "post";

export interface FestWindow {
  /** YYYY-MM-DD, first fest day in `timeZone`. */
  startDate: string;
  /** YYYY-MM-DD, last fest day in `timeZone` (inclusive). */
  endDate: string;
  timeZone: string;
}

/** Before this many days ahead of the start, Home shows the teaser instead of "pre". */
export const TEASER_LEAD_DAYS = 14;

export const MOCK_NOW_PARAM = "mockNow";
export const MOCK_NOW_STORAGE_KEY = "aarohan26:mockNow";

/** Fest window from env. Server only: client code receives the window as a prop. */
export function getFestWindow(): FestWindow {
  const env = getServerEnv();
  return {
    startDate: env.FEST_START_DATE,
    endDate: env.FEST_END_DATE,
    timeZone: env.FEST_TIMEZONE,
  };
}

/** `start` is inclusive; `end` is exclusive (the midnight after the last fest day). */
export function getFestBounds(window: FestWindow): { start: Date; end: Date } {
  return {
    start: startOfZonedDay(window.startDate, window.timeZone),
    end: startOfZonedDay(nextDate(window.endDate), window.timeZone),
  };
}

export function getPhase(now: Date, window: FestWindow = getFestWindow()): Phase {
  const { start, end } = getFestBounds(window);
  const t = now.getTime();
  if (t >= end.getTime()) return "post";
  if (t >= start.getTime()) return "live";
  if (t >= start.getTime() - TEASER_LEAD_DAYS * 86_400_000) return "pre";
  return "teaser";
}

interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GetNowOptions {
  /** ALLOW_MOCK_NOW. Without `true`, mockNow is ignored entirely. */
  allowMockNow?: boolean;
  /** Query string, defaults to window.location.search in the browser. */
  search?: string;
  storage?: MinimalStorage | null;
  real?: Date;
}

function parseIso(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The current time for the app. With allowMockNow, `?mockNow=ISO` overrides it and is kept in
 * sessionStorage for the rest of the tab session; `?mockNow=` (empty) clears it.
 */
export function getNow(options: GetNowOptions = {}): Date {
  const real = options.real ?? new Date();
  if (!options.allowMockNow) return real;

  const inBrowser = typeof window !== "undefined";
  const search = options.search ?? (inBrowser ? window.location.search : "");
  let storage: MinimalStorage | null = null;
  try {
    storage = options.storage !== undefined ? options.storage : inBrowser ? sessionStorage : null;
  } catch {
    storage = null;
  }

  const params = new URLSearchParams(search);
  if (params.has(MOCK_NOW_PARAM)) {
    const fromUrl = parseIso(params.get(MOCK_NOW_PARAM));
    if (fromUrl) {
      storage?.setItem(MOCK_NOW_STORAGE_KEY, fromUrl.toISOString());
      return fromUrl;
    }
    if (params.get(MOCK_NOW_PARAM) === "") storage?.removeItem(MOCK_NOW_STORAGE_KEY);
    return real;
  }
  return parseIso(storage?.getItem(MOCK_NOW_STORAGE_KEY)) ?? real;
}
