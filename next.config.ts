import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// These routes are static shells only; personalized tickets and scanner grants load from IndexedDB.
const SHELL_ROUTES = ["/scores", "/map", "/offline", "/offline/scan", "/me/tickets"];
const CHROME_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/maps/campus.svg",
];
const revision = process.env.GIT_COMMIT_SHA ?? crypto.randomUUID();
const s3Origins = process.env.APP_AWS_REGION
  ? [process.env.S3_BUCKET_UPLOADS, process.env.S3_BUCKET_CERTIFICATES]
      .filter((bucket): bucket is string => Boolean(bucket))
      .map((bucket) => `https://${bucket}.s3.${process.env.APP_AWS_REGION}.amazonaws.com`)
  : [];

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
  serverExternalPackages: ["ably"],
  async headers() {
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.razorpay.com https://api.razorpay.com",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "frame-src 'self' https://checkout.razorpay.com https://api.razorpay.com",
      "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: ${s3Origins.join(" ")}`,
      `connect-src 'self' https://rest.ably.io https://realtime.ably.io wss://realtime.ably.io https://*.ably-realtime.com wss://*.ably-realtime.com https://checkout.razorpay.com https://api.razorpay.com ${s3Origins.join(" ")}`,
      "font-src 'self'",
      "worker-src 'self' blob:",
    ].join("; ");
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(), microphone=(), payment=(self)",
          },
          { key: "X-Frame-Options", value: "DENY" },
          ...(process.env.NODE_ENV === "production" && process.env.CSP_REPORT_ONLY !== "true"
            ? [{ key: "Content-Security-Policy", value: csp }]
            : [{ key: "Content-Security-Policy-Report-Only", value: csp }]),
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
