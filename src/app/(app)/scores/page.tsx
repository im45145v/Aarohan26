import type { Metadata } from "next";
import { Suspense } from "react";
import { ScoresExplorer } from "@/components/events/scores-explorer";

export const metadata: Metadata = { title: "Scores" };

export default function ScoresPage() {
  return <Suspense fallback={<p className="text-muted text-sm">Loading scores...</p>}><ScoresExplorer /></Suspense>;
}
