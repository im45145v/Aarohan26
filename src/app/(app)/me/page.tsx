import type { Metadata } from "next";
import { User } from "lucide-react";

import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Me" };

export default function MePage() {
  return (
    <EmptyState
      icon={User}
      title="Your profile is empty"
      description="Sign in to see your events, team and QR ticket."
    />
  );
}
