import type { Metadata } from "next";
import { WifiOff } from "lucide-react";

import { RetryButton } from "@/components/pwa/retry-button";
import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-4">
      <EmptyState
        icon={WifiOff}
        title="You're offline"
        description="This page isn't saved on your phone yet. Pages you've already opened still work."
      >
        <RetryButton />
      </EmptyState>
    </main>
  );
}
