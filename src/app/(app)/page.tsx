import { InstallNudge } from "@/components/home/install-nudge";
import { PhaseHero } from "@/components/home/phase-hero";
import { getFestWindow } from "@/lib/clock";
import { getServerEnv } from "@/lib/env";
import { getNow, getPhase } from "@/lib/clock";
import { currentUser } from "@/server/current-user";
import { getMyRegistrations } from "@/server/my-registrations";
import { listEvents } from "@/server/events";
import { liveAndNext } from "@/lib/schedule";
import { listNotifications } from "@/server/messaging";
import { getHomeScores } from "@/server/home-scores";
import { formatEventDateTime } from "@/lib/time";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CalendarClock, MapPin } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const env = getServerEnv();
  const query = await searchParams;
  const mock =
    env.ALLOW_MOCK_NOW && typeof query.mockNow === "string"
      ? `?mockNow=${encodeURIComponent(query.mockNow)}`
      : "";
  const now = getNow({ allowMockNow: env.ALLOW_MOCK_NOW, search: mock, storage: null });
  const phase = getPhase(now);
  let events: Awaited<ReturnType<typeof listEvents>> = [];
  try {
    events = await listEvents({}, now.toISOString());
  } catch {
    events = [];
  }
  const user = await currentUser();
  let mine: Awaited<ReturnType<typeof getMyRegistrations>> = { registrations: [], invitations: [] };
  if (user) {
    try {
      mine = await getMyRegistrations(user.id);
    } catch {
      mine = { registrations: [], invitations: [] };
    }
  }
  let inbox: Awaited<ReturnType<typeof listNotifications>> = [];
  if (user) {
    try {
      inbox = await listNotifications(user.id);
    } catch {
      inbox = [];
    }
  }
  const live = liveAndNext(events, now);
  let highlights: Awaited<ReturnType<typeof getHomeScores>> = { fixtures: [], tally: [] };
  try {
    highlights = await getHomeScores(phase, events.map((event) => event.id), mine.registrations);
  } catch {
    highlights = { fixtures: [], tally: [] };
  }
  const eventNames = new Map(events.map((event) => [event.id, event.title]));
  const mineEvents = mine.registrations
    .filter((registration) => registration.status !== "cancelled")
    .map((registration) => events.find((event) => event.slug === registration.slug))
    .filter((event): event is (typeof events)[number] => Boolean(event));
  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-6">
      <p className="text-accent text-[32px] leading-[1.5] font-extrabold tracking-[-1px]">
        {env.FEST_NAME}
      </p>
      <PhaseHero
        festName={env.FEST_NAME}
        window={getFestWindow()}
        allowMockNow={env.ALLOW_MOCK_NOW}
      />
      {phase !== "teaser" && <section className="rounded-card space-y-3 border border-hairline bg-surface p-4">
        <h2 className="font-bold">{phase === "pre" ? "Your fixtures" : phase === "live" ? "Live scores" : "Results"}</h2>
        {highlights.fixtures.length ? highlights.fixtures.map((fixture) => <article key={fixture.id} className="border-b border-hairline pb-2 last:border-0">
          <p className="text-muted text-sm">{eventNames.get(fixture.eventId) ?? "Event"} · {fixture.status}</p>
          <p className="font-semibold">{fixture.sides[0] ?? "TBD"} {fixture.scores.length >= 2 ? `${fixture.scores[0]} : ${fixture.scores[1]}` : "vs"} {fixture.sides[1] ?? "TBD"}</p>
          {fixture.start && <p className="text-muted text-sm">{formatEventDateTime(fixture.start)}</p>}
        </article>) : <p className="text-muted text-sm">{phase === "pre" ? "No fixtures for your confirmed entries yet." : phase === "live" ? "No live matches right now." : "No results have been published yet."}</p>}
        <Link href="/scores" className="text-accent inline-flex min-h-11 items-center text-sm font-bold">View scores →</Link>
        {phase !== "pre" && <>
          <h3 className="font-bold">Medal tally</h3>
          {highlights.tally.length ? <ol className="space-y-1 text-sm">
            {highlights.tally.map((row) => <li key={row.collegeId}>{row.name} · {row.gold} gold · {row.silver} silver · {row.bronze} bronze</li>)}
          </ol> : <p className="text-muted text-sm">No medals have been published yet.</p>}
          <Link href="/scores?view=medals" className="text-accent inline-flex min-h-11 items-center text-sm font-bold">View medal tally →</Link>
          {phase === "post" && <Link href="/me/certificates" className="text-accent inline-flex min-h-11 items-center text-sm font-bold">View my certificates →</Link>}
        </>}
      </section>}
      <InstallNudge />
      {inbox[0] && (
        <Link href="/inbox" className="rounded-card bg-surface border-hairline block border p-4">
          <p className="text-accent text-xs font-bold uppercase">Latest · {inbox[0].kind}</p>
          <h2 className="mt-1 font-bold">{inbox[0].title}</h2>
          <p className="text-muted mt-1 line-clamp-2 text-sm">{inbox[0].body}</p>
          <span className="text-accent mt-2 inline-flex min-h-11 items-center text-sm font-bold">Open inbox →</span>
        </Link>
      )}
      {phase === "pre" && (
        <section className="rounded-card bg-surface space-y-3 border p-4">
          <h2 className="font-bold">Your registration status</h2>
          {mineEvents.length ? (
            mineEvents.map((event) => (
              <Link key={event.id} href={`/events/${event.slug}`} className="block text-sm">
                <span className="font-semibold">{event.title}</span>
                <span className="text-muted ml-2">{event.registrationState}</span>
              </Link>
            ))
          ) : (
            <p className="text-muted text-sm">No event registrations yet.</p>
          )}
          <Button asChild size="sm">
            <Link href="/events">Register for events</Link>
          </Button>
        </section>
      )}
      {phase === "live" && (
        <section className="rounded-card bg-surface space-y-3 border p-4">
          <h2 className="font-bold">Events on the schedule now</h2>
          {live.live.length ? (
            live.live.map((event) => (
              <Link key={event.id} href={`/events/${event.slug}`} className="block">
                <p className="font-semibold">{event.title}</p>
                {event.slots[0] && (
                  <p className="text-muted flex items-center gap-2 text-xs">
                    <CalendarClock className="size-3.5" />
                    <MapPin className="size-3.5" /> {event.slots[0].venue.name}
                  </p>
                )}
              </Link>
            ))
          ) : (
            <p className="text-muted text-sm">No live events right now.</p>
          )}
          {mineEvents.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link href="/me">My events</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/me/tickets">My tickets</Link>
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
