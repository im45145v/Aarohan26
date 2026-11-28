import type { Metadata } from "next";
import { VenueMap } from "@/components/events/venue-map";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  return <VenueMap />;
}
