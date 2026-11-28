import type { Metadata } from "next";
import { ScoresExplorer } from "@/components/events/scores-explorer";

export const metadata: Metadata = { title: "Scores" };

export default function ScoresPage() {
  return <ScoresExplorer />;
}
