export function localNotificationUrl(candidate: unknown, origin: string): URL {
  if (typeof candidate === "string" && candidate.startsWith("/") && URL.canParse(candidate, origin)) {
    const url = new URL(candidate, origin);
    if (url.origin === origin) return url;
  }
  return new URL("/inbox", origin);
}
