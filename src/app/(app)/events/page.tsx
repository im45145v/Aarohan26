import Link from "next/link";
import { Suspense } from "react";
import { ScheduleExplorer } from "@/components/events/schedule-explorer";
import { getServerEnv } from "@/lib/env";
import { getFestWindow, getNow } from "@/lib/clock";
import { listEvents, listSports, listVenues } from "@/server/events";
import { parseEventQuery, type Query } from "@/server/event-query";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events" };
export default async function EventsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { parsed, mockNow } = parseEventQuery(query);
  if (!parsed.success)
    return (
      <p role="alert">
        Invalid filters.{" "}
        <Link className="text-accent underline" href="/events">
          Reset filters
        </Link>
      </p>
    );
  const [events, sports, venues] = await Promise.all([
    listEvents(parsed.data, mockNow),
    listSports(),
    listVenues(),
  ]);
  const env = getServerEnv();
  const now = getNow({
    allowMockNow: env.ALLOW_MOCK_NOW,
    search: mockNow ? `?mockNow=${encodeURIComponent(mockNow)}` : "",
    storage: null,
  });
  const fest = getFestWindow();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: fest.timeZone }).format(now);
  const initialDay = today >= fest.startDate && today <= fest.endDate ? today : fest.startDate;
  return (
    <div className="mx-auto max-w-[900px]">
      <Suspense fallback={<p className="text-muted">Loading schedule…</p>}>
        <ScheduleExplorer
          allowMockNow={env.ALLOW_MOCK_NOW}
          initialDay={initialDay}
          initialView={
            typeof query.view === "string" &&
            ["list", "timeline", "sport", "venue", "live"].includes(query.view)
              ? (query.view as "list" | "timeline" | "sport" | "venue" | "live")
              : "list"
          }
          initial={{
            events,
            sports,
            venues,
            festSettings: {
              name: "Aarohan 3.0",
              timezone: fest.timeZone,
              startDate: fest.startDate,
              endDate: fest.endDate,
            },
          }}
        />
      </Suspense>
    </div>
  );
}
