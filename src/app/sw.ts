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
    // Redirect (not rewrite) so the Next.js router hydrates the /offline route, not a 404.
    return Response.redirect(new URL("/offline", request.url).href, 302);
  }
  return Response.error();
});

serwist.addEventListeners();
