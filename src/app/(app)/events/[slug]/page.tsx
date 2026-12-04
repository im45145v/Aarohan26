import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Catalog } from "@/components/events/catalog";
import { EventDetail } from "@/components/events/detail";
import { getFestWindow } from "@/lib/clock";
import { getServerEnv } from "@/lib/env";
import { getEventBySlug, listEvents, listSports, listVenues } from "@/server/events";
import { parseEventQuery, type Query } from "@/server/event-query";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Query> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event) return { title: "Event not found" };
  const description = `${event.sport.name} · ${event.category} · ${event.feeLabel} at Aarohan26`;
  const url = new URL(`/events/${event.slug}`, getServerEnv().APP_URL).toString();
  return {
    title: event.title,
    description,
    alternates: { canonical: url },
    openGraph: { title: event.title, description, url, type: "website" },
  };
}
export default async function EventPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const { parsed, mode, mockNow } = parseEventQuery(query);
  if (!parsed.success) notFound();
  const [event, events, sports, venues] = await Promise.all([
    getEventBySlug(slug, mockNow),
    listEvents(parsed.data, mockNow),
    listSports(),
    listVenues(),
  ]);
  if (!event) notFound();
  const fest = getFestWindow();
  const backParams = new URLSearchParams();
  for (const [key, value] of Object.entries(parsed.data)) if (value) backParams.set(key, value);
  if (mode === "sport") backParams.set("mode", mode);
  if (mockNow) backParams.set("mockNow", mockNow);
  const backHref = `/events${backParams.size ? `?${backParams}` : ""}`;
  return (
    <div className="mx-auto grid max-w-[1200px] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="hidden lg:block">
        <Catalog
          events={events}
          sports={sports}
          venues={venues}
          filters={parsed.data}
          mode={mode}
          mockNow={mockNow}
          fest={{ startDate: fest.startDate, timeZone: fest.timeZone }}
          selected={slug}
        />
      </div>
      <EventDetail event={event} timeZone={fest.timeZone} backHref={backHref} />
    </div>
  );
}
