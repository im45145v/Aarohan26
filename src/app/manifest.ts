import type { MetadataRoute } from "next";

import { readColorToken } from "@/lib/tokens";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Aarohan26",
    short_name: "Aarohan26",
    description: "The sports fest app for the eastern IIMs: events, fixtures, scores and tickets.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: readColorToken("surface"),
    theme_color: readColorToken("accent"),
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
