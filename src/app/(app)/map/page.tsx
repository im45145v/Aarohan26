import type { Metadata } from "next";
import { MapPin } from "lucide-react";

import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  return (
    <EmptyState
      icon={MapPin}
      title="Venue map coming soon"
      description="Find grounds, courts and help desks around the campus."
    />
  );
}
