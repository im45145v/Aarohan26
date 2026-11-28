import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { listEvents } from "@/server/events";
import { SelectionButton, SelectionList, SelectionReview } from "@/components/events/selection";
import { safeReturnPath } from "@/lib/return-path";

export const dynamic = "force-dynamic";
export default async function PickEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (!(await currentUser())) redirect("/sign-in");
  const events = await listEvents({ open: "1" });
  const next = safeReturnPath((await searchParams).next) ?? "/me";
  return (
    <div className="mx-auto max-w-[720px]">
      <h2 className="text-xl font-bold">Pick your events</h2>
      <p className="text-muted mt-2 text-sm">Optional: save some picks or start registering now.</p>
      <Link
        href={next}
        className="text-accent mt-2 inline-flex min-h-11 items-center font-bold underline"
      >
        Skip for now
      </Link>
      <SelectionList />
      <SelectionReview events={events} />
      <div className="mt-5 space-y-3">
        {events.map((event) => (
          <article key={event.id} className="rounded-card bg-surface space-y-3 border p-4">
            <h3 className="font-bold">{event.title}</h3>
            <p className="text-muted text-sm">
              {event.category} · {event.participation} · {event.feeLabel}
            </p>
            <SelectionButton item={{ id: event.id, title: event.title, slug: event.slug }} />
          </article>
        ))}
      </div>
      <Link
        href={next}
        className="text-accent mt-5 inline-flex min-h-11 items-center font-bold underline"
      >
        {next === "/me" ? "Continue to Me" : "Continue"}
      </Link>
    </div>
  );
}
