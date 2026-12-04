import type { Metadata, Viewport } from "next";
import { Anton, Montserrat } from "next/font/google";

import { PwaUpdater } from "@/components/pwa/pwa-updater";
import { Toaster } from "@/components/ui/sonner";
import { readColorToken } from "@/lib/tokens";

import "./globals.css";

const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-anton",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  variable: "--font-montserrat",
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
  themeColor: readColorToken("arena"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${montserrat.variable}`}>
      <body>
        {children}
        <Toaster />
        <PwaUpdater />
      </body>
    </html>
  );
}
