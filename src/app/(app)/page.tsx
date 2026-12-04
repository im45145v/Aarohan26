import { InstallNudge } from "@/components/home/install-nudge";
import { PhaseHero } from "@/components/home/phase-hero";
import { getServerEnv } from "@/lib/env";
import { getFestWindow, getNow, getPhase } from "@/lib/clock";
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
import Image from "next/image";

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
    highlights = await getHomeScores(
      phase,
      events.map((event) => event.id),
      mine.registrations,
    );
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
      <section className="hero-card overflow-hidden">
        <div className="grid min-h-56 grid-cols-[minmax(96px,0.75fr)_minmax(0,1.25fr)]">
          <div className="relative min-h-56">
            <Image
              src="/brand/aarohan-athlete-bw.png"
              alt="Black-and-white photograph of an athlete in motion"
              fill
              sizes="(max-width: 640px) 30vw, 220px"
              className="object-cover object-[center_38%] grayscale"
              priority
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-transparent to-[var(--hero-to)]"
            />
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-2 p-4 sm:p-6">
            <h1 className="font-display text-[clamp(2rem,7vw,3rem)] leading-none">
              {env.FEST_NAME}
            </h1>
            <p className="text-sm">Three Days. One Arena. Endless Glory.</p>
            <p className="font-display text-[30px] leading-none">25–27</p>
            <p className="text-xs font-bold tracking-[0.12em] uppercase">December 2026</p>
          </div>
        </div>
        <div aria-hidden="true" className="ribbon h-1.5" />
      </section>
      <PhaseHero
        festName={env.FEST_NAME}
        window={getFestWindow()}
        allowMockNow={env.ALLOW_MOCK_NOW}
      />
      {phase !== "teaser" && (
        <section className="rounded-card border-hairline bg-surface space-y-3 border p-4">
          <h2 className="font-bold">
            {phase === "pre" ? "Your fixtures" : phase === "live" ? "Live scores" : "Results"}
          </h2>
          {highlights.fixtures.length ? (
            highlights.fixtures.map((fixture) => (
              <article key={fixture.id} className="border-hairline border-b pb-2 last:border-0">
                <p className="text-muted text-sm">
                  {eventNames.get(fixture.eventId) ?? "Event"} · {fixture.status}
                </p>
                <p className="font-semibold">
                  {fixture.sides[0] ?? "TBD"}{" "}
                  {fixture.scores.length >= 2
                    ? `${fixture.scores[0]} : ${fixture.scores[1]}`
                    : "vs"}{" "}
                  {fixture.sides[1] ?? "TBD"}
                </p>
                {fixture.start && (
                  <p className="text-muted text-sm">{formatEventDateTime(fixture.start)}</p>
                )}
              </article>
            ))
          ) : (
            <p className="text-muted text-sm">
              {phase === "pre"
                ? "Fixture schedule: To be announced."
                : phase === "live"
                  ? "No live matches right now."
                  : "Results: To be announced."}
            </p>
          )}
          <Link
            href="/scores"
            className="text-accent inline-flex min-h-11 items-center text-sm font-bold"
          >
            View scores →
          </Link>
          {phase !== "pre" && (
            <>
              <h3 className="font-bold">Medal tally</h3>
              {highlights.tally.length ? (
                <ol className="space-y-1 text-sm">
                  {highlights.tally.map((row) => (
                    <li key={row.collegeId}>
                      {row.name} · {row.gold} gold · {row.silver} silver · {row.bronze} bronze
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-muted text-sm">No medals have been published yet.</p>
              )}
              <Link
                href="/scores?view=medals"
                className="text-accent inline-flex min-h-11 items-center text-sm font-bold"
              >
                View medal tally →
              </Link>
              {phase === "post" && (
                <Link
                  href="/me/certificates"
                  className="text-accent inline-flex min-h-11 items-center text-sm font-bold"
                >
                  View my certificates →
                </Link>
              )}
            </>
          )}
        </section>
      )}
      <InstallNudge />
      {inbox[0] && (
        <Link href="/inbox" className="rounded-card bg-surface border-hairline block border p-4">
          <p className="text-accent text-xs font-bold uppercase">Latest · {inbox[0].kind}</p>
          <h2 className="mt-1 font-bold">{inbox[0].title}</h2>
          <p className="text-muted mt-1 line-clamp-2 text-sm">{inbox[0].body}</p>
          <span className="text-accent mt-2 inline-flex min-h-11 items-center text-sm font-bold">
            Open inbox →
          </span>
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
