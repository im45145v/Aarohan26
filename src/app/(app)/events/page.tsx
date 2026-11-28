import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";

import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <EmptyState
      icon={CalendarDays}
      title="No events yet"
      description="Sports, fees and registration open soon. Check back shortly."
    />
  );
}
