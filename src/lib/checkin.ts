export type ManifestEntry = {
  registrationId: string;
  eventId: string;
  eventTitle: string;
  tokenHash: string;
  shortCode: string;
  displayName: string;
  college: string;
  teamName?: string;
  status: "confirmed" | "void";
  checkedInAt?: string;
  gate?: string;
  notes?: string;
};

export type ScanDecision =
  | { kind: "valid"; entry: ManifestEntry }
  | { kind: "duplicate"; entry: ManifestEntry }
  | { kind: "wrong_event"; entry: ManifestEntry }
  | { kind: "void"; entry?: ManifestEntry }
  | { kind: "unknown" };

export function extractTicketToken(value: string) {
  const cleaned = value.trim();
  const token = cleaned.startsWith("A26:") ? cleaned.slice(4) : cleaned;
  return /^[A-Za-z0-9_-]{20,64}$/.test(token) ? token : null;
}

export async function hashTicketToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function resolveManifestScan(
  tokenHash: string,
  activeEntries: ManifestEntry[],
  voidTokenHashes: string[],
  selectedEventId: string,
): ScanDecision {
  const entry = activeEntries.find((row) => row.tokenHash === tokenHash);
  if (entry) {
    if (entry.status !== "confirmed") return { kind: "void", entry };
    if (entry.eventId !== selectedEventId) return { kind: "wrong_event", entry };
    if (entry.checkedInAt) return { kind: "duplicate", entry };
    return { kind: "valid", entry };
  }
  if (voidTokenHashes.includes(tokenHash)) return { kind: "void" };
  return { kind: "unknown" };
}
