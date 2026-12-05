import Link from "next/link";
import { ArrowLeft, CalendarClock, MapPin } from "lucide-react";
import { formatEventDateTime } from "@/lib/time";
import type { CatalogEvent } from "@/server/events";
import { RegisterButton } from "./register-button";
import { stateLabels } from "./catalog";
import { SelectionButton } from "./selection";
import { EventActions } from "./event-actions";

export function EventDetail({
  event,
  timeZone,
  backHref,
}: {
  event: CatalogEvent;
  timeZone: string;
  backHref: string;
}) {
  return (
    <article className="rounded-hero bg-surface border p-5">
      <Link
        href={backHref}
        className="text-accent mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold"
      >
        <ArrowLeft className="size-4" /> Back to events
      </Link>
      <p className="text-muted text-xs font-semibold uppercase">
        {event.sport.name} · {event.category} · {event.participation}
      </p>
      <h2 className="text-fg-strong mt-2 text-xl font-bold">{event.title}</h2>
      <p className="mt-2 font-semibold">{event.feeLabel}</p>
      <p className="text-muted mt-1 text-sm">{stateLabels[event.registrationState]}</p>
      <EventActions eventId={event.id} slug={event.slug} title={event.title} />
      <div className="mt-5">
        <RegisterButton
          state={event.registrationState}
          eventId={event.id}
          eventSlug={event.slug}
          participation={event.participation}
          feeLabel={event.feeLabel}
        />
        <div className="mt-3">
          <SelectionButton item={{ id: event.id, title: event.title, slug: event.slug }} />
        </div>
      </div>
      <section className="mt-6">
        <h3 className="font-bold">When and where</h3>
        {event.slots.map((slot, index) => (
          <div key={`${slot.start}-${index}`} className="text-muted mt-3 text-sm">
            <p className="flex items-center gap-2">
              <CalendarClock className="size-4" />
              {formatEventDateTime(slot.start, timeZone)} –{" "}
              {formatEventDateTime(slot.end, timeZone)} ({timeZone})
            </p>
            <p className="mt-1 flex items-center gap-2">
              <MapPin className="size-4" />
              {slot.venue.name}
              {slot.venue.notes ? ` · ${slot.venue.notes}` : ""}
            </p>
          </div>
        ))}
        {event.slots.length === 0 && (
          <p className="text-muted mt-3 text-sm">Schedule: To be announced.</p>
        )}
      </section>
      <section className="mt-6">
        <h3 className="font-bold">Details</h3>
        {event.description && (
          <p className="text-muted mt-2 text-sm whitespace-pre-wrap">{event.description}</p>
        )}
        <p className="text-muted mt-2 text-sm">
          Category: {event.category}.{" "}
          {event.participation === "team"
            ? event.teamMin !== undefined && event.teamMax !== undefined
              ? `Team size: ${event.teamMin}–${event.teamMax}${event.minWomen ? `; at least ${event.minWomen} women` : ""}.`
              : "Team size: To be announced."
            : "Individual event."}
        </p>
        <p className="text-muted mt-2 text-sm">
          Eligibility:{" "}
          {event.eligibility.colleges.length
            ? event.eligibility.colleges.join(", ")
            : "All participating colleges"}
          {event.eligibility.programmes.length
            ? `; ${event.eligibility.programmes.join(", ")}`
            : ""}
          .
        </p>
        {event.collegeApproval && (
          <p className="text-muted mt-2 text-sm">College approval is required.</p>
        )}
        <p className="text-muted mt-2 text-sm">
          Registration: {event.regOpenAt && event.regCloseAt
            ? `${formatEventDateTime(event.regOpenAt, timeZone)} – ${formatEventDateTime(event.regCloseAt, timeZone)} (${timeZone})`
            : "To be announced."}
        </p>
      </section>
      <section className="mt-6">
        <h3 className="font-bold">Rules</h3>
        <p className="text-muted mt-2 text-sm whitespace-pre-wrap">{event.rules}</p>
      </section>
    </article>
  );
}
