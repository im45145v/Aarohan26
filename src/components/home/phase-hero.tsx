"use client";

import Link from "next/link";
import { ArrowRight, Radio, Trophy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getFestBounds, getPhase, type FestWindow, type Phase } from "@/lib/clock";
import { formatEventDate, formatEventDateTime } from "@/lib/time";

import { useNow } from "./use-now";

interface PhaseHeroProps {
  festName: string;
  window: FestWindow;
  allowMockNow: boolean;
}

function splitCountdown(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  return {
    days: Math.floor(totalMinutes / 1440),
    hours: Math.floor((totalMinutes % 1440) / 60),
    minutes: totalMinutes % 60,
  };
}

function Countdown({ ms }: { ms: number }) {
  const { days, hours, minutes } = splitCountdown(ms);
  return (
    <dl className="mt-3 flex gap-3" aria-label="Time until the fest starts">
      {[
        ["Days", days],
        ["Hours", hours],
        ["Mins", minutes],
      ].map(([label, value]) => (
        <div
          key={label}
          className="rounded-card border-hairline bg-surface flex min-w-16 flex-col items-center border px-3 py-2"
        >
          <dd className="font-display text-fg-strong text-[26px] leading-[1.1] tabular-nums">
            {value}
          </dd>
          <dt className="text-muted text-xs">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

const COPY: Record<Exclude<Phase, "teaser">, { title: string; body: string }> = {
  pre: {
    title: "Pick your events",
    body: "Registration is open. Choose your sports, form your team and lock in your spot.",
  },
  live: {
    title: "The games are on",
    body: "Follow fixtures, live scores and the medal tally as they happen.",
  },
  post: {
    title: "Thanks for playing",
    body: "Final results, medals and certificates for everyone who took part.",
  },
};

export function PhaseHero({ festName, window, allowMockNow }: PhaseHeroProps) {
  const now = useNow(allowMockNow);

  if (!now) {
    return (
      <div className="hero-card p-5" aria-busy="true">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-7 w-3/4" />
        <Skeleton className="mt-3 h-4 w-full" />
        <Skeleton className="mt-6 h-11 w-36 rounded-full" />
      </div>
    );
  }

  const phase = getPhase(now, window);
  const { start, end } = getFestBounds(window);
  const lastDay = new Date(end.getTime() - 1);
  const dates = `${formatEventDate(start, window.timeZone)} to ${formatEventDate(lastDay, window.timeZone)}`;

  return (
    <section className="hero-card p-5" aria-labelledby="hero-title" data-phase={phase}>
      {phase === "teaser" && (
        <>
          <Badge>Coming soon</Badge>
          <h2 id="hero-title" className="text-fg-strong mt-3 text-xl font-bold tracking-[-0.5px]">
            {festName} starts soon
          </h2>
          <p className="text-muted mt-1 text-sm">{dates}. The schedule is on its way.</p>
          <Countdown ms={start.getTime() - now.getTime()} />
        </>
      )}
      {phase === "pre" && (
        <>
          <Badge>Registration open</Badge>
          <h2 id="hero-title" className="text-fg-strong mt-3 text-xl font-bold tracking-[-0.5px]">
            {COPY.pre.title}
          </h2>
          <p className="text-muted mt-1 text-sm">{COPY.pre.body}</p>
          <Button asChild className="mt-5">
            <Link href="/events">
              Register <ArrowRight />
            </Link>
          </Button>
        </>
      )}
      {phase === "live" && (
        <>
          <Badge variant="live">
            <Radio className="size-3" aria-hidden="true" /> Live now
          </Badge>
          <h2 id="hero-title" className="text-fg-strong mt-3 text-xl font-bold tracking-[-0.5px]">
            {COPY.live.title}
          </h2>
          <p className="text-muted mt-1 text-sm">{COPY.live.body}</p>
          <Button asChild className="mt-5">
            <Link href="/scores">
              See scores <ArrowRight />
            </Link>
          </Button>
        </>
      )}
      {phase === "post" && (
        <>
          <Badge variant="success">
            <Trophy className="size-3" aria-hidden="true" /> Results
          </Badge>
          <h2 id="hero-title" className="text-fg-strong mt-3 text-xl font-bold tracking-[-0.5px]">
            {COPY.post.title}
          </h2>
          <p className="text-muted mt-1 text-sm">{COPY.post.body}</p>
          <Button asChild className="mt-5">
            <Link href="/scores">
              See results <ArrowRight />
            </Link>
          </Button>
        </>
      )}
      {allowMockNow && (
        <p className="text-muted mt-4 text-xs">
          Preview clock: {formatEventDateTime(now, window.timeZone)}
        </p>
      )}
    </section>
  );
}
