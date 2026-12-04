"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

export function ChatIndicator() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const response = await fetch("/api/chat/channels", { cache: "no-store" });
        if (!response.ok) return;
        const value = await response.json() as { channels: { unread: number }[] };
        if (active) setUnread(value.channels.reduce((sum, channel) => sum + channel.unread, 0));
      } catch {
        // Keep the last known badge while offline.
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
    };
  }, []);
  return (
    <Link href="/chat" className="relative inline-flex min-h-11 min-w-11 items-center justify-center" aria-label={`Chat${unread ? `, ${unread} unread` : ""}`}>
      <MessageCircle className="size-4" />
      {unread > 0 && (
        <span className="bg-court-blue text-on-accent absolute top-0 right-0 min-w-4 rounded-full px-1 text-center text-[10px] font-bold tabular-nums">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}
