"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { clearPrivateOfflineData } from "@/lib/offline-db";

export function OfflineIdentitySync() {
  const pathname = usePathname();

  useEffect(() => {
    let active = true;
    async function syncIdentity() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        if (!response.ok) return;
        const session = await response.json() as { user?: { id?: string } };
        const userId = session.user?.id;
        if (!active || !userId) return;

        const ticketOwner = localStorage.getItem("aarohan26-ticket-owner");
        if (ticketOwner && ticketOwner !== userId)
          localStorage.removeItem("aarohan26-ticket-owner");

        const scannerOwner = localStorage.getItem("aarohan26-scan-owner");
        if (scannerOwner && scannerOwner !== userId)
          await clearPrivateOfflineData(scannerOwner);
      } catch {
        // Offline: keep this device's last-synced tickets available to its current owner.
      }
    }
    void syncIdentity();
    return () => { active = false; };
  }, [pathname]);

  return null;
}
