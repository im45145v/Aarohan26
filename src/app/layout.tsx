import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import { PwaUpdater } from "@/components/pwa/pwa-updater";
import { Toaster } from "@/components/ui/sonner";
import { readColorToken } from "@/lib/tokens";

import "./globals.css";

// Poppins (SIL OFL), self-hosted. Files are committed so builds need no network.
const poppins = localFont({
  src: [
    { path: "./fonts/poppins-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/poppins-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/poppins-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/poppins-latin-700-normal.woff2", weight: "700", style: "normal" },
    { path: "./fonts/poppins-latin-800-normal.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Aarohan26", template: "%s | Aarohan26" },
  description: "The sports fest app for the eastern IIMs: events, fixtures, scores and tickets.",
  applicationName: "Aarohan26",
  appleWebApp: { capable: true, title: "Aarohan26", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: readColorToken("accent"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={poppins.variable}>
      <body>
        {children}
        <Toaster />
        <PwaUpdater />
      </body>
    </html>
  );
}
