import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// Public shell routes and the offline fallback. /me is private and must not be precached.
const SHELL_ROUTES = ["/", "/scores", "/map", "/offline"];
const CHROME_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const revision = process.env.GIT_COMMIT_SHA ?? crypto.randomUUID();

// Allow-list for the precache: Next.js build chrome (JS, CSS, fonts), icons and the manifest.
const SHELL_ASSET = /^\/_next\/static\/|^\/icons\/|^\/manifest\.webmanifest$/;

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  reloadOnOnline: false,
  additionalPrecacheEntries: [...SHELL_ROUTES, ...CHROME_ASSETS].map((url) => ({ url, revision })),
  manifestTransforms: [
    async (entries) => ({
      manifest: entries.filter(
        (e) =>
          SHELL_ASSET.test(e.url) || SHELL_ROUTES.includes(e.url) || CHROME_ASSETS.includes(e.url),
      ),
      warnings: [],
    }),
  ],
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default withSerwist(nextConfig);
