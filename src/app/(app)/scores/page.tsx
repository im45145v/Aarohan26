import type { Metadata } from "next";
import { Trophy } from "lucide-react";

import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Scores" };

export default function ScoresPage() {
  return (
    <EmptyState
      icon={Trophy}
      title="No scores yet"
      description="Fixtures, live scores and the medal tally appear here once play begins."
    />
  );
}
