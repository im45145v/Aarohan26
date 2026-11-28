import {
  NetworkFirst,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Only the public app shell is precached (see next.config.ts). No runtime caching: private
// profiles, payments and sign-in need a connection; offline data arrives later through IndexedDB.
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { ignoreURLParametersMatching: [/.*/] },
  skipWaiting: false, // wait for the user to tap "Update"
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ request, url }) =>
        request.destination === "document" && url.pathname.startsWith("/events"),
      handler: new NetworkFirst({
        cacheName: "aarohan26-events-shell",
        networkTimeoutSeconds: 3,
      }),
    },
  ],
});

// Anything not precached goes to the network; a failed page navigation shows /offline.
serwist.setDefaultHandler(new NetworkOnly());
serwist.setCatchHandler(async ({ request }) => {
  if (request.destination === "document") {
    const url = new URL(request.url);
    if (url.pathname === "/staff/scan") {
      return Response.redirect(new URL("/offline/scan", request.url).href, 302);
    }
    // Redirect (not rewrite) so the Next.js router hydrates the /offline route, not a 404.
    return Response.redirect(new URL("/offline", request.url).href, 302);
  }
  return Response.error();
});

serwist.addEventListeners();

self.addEventListener("push", (event) => {
  const payload = (() => {
    try {
      return event.data?.json() as { title?: string; body?: string; link?: string } | undefined;
    } catch {
      return undefined;
    }
  })();
  event.waitUntil(
    self.registration.showNotification(payload?.title || "Aarohan26 update", {
      body: payload?.body || "There is a new event update.",
      data: { link: payload?.link || "/inbox" },
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const candidate = event.notification.data?.link;
  const url = typeof candidate === "string" && candidate.startsWith("/")
    ? new URL(candidate, self.location.origin)
    : new URL("/inbox", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        await existing.navigate(url.href);
        return existing.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
