import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { EventContentForm } from "@/components/staff/event-content-form";
import { currentUser } from "@/server/current-user";
import { listStaffEvents } from "@/server/staff";

export default async function StaffEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await currentUser();
  const { id } = await params;
  if (!user || !can(user, "event:edit-content", { eventId: id })) notFound();
  const events = await listStaffEvents(user, { eventId: id });
  const event = events[0];
  if (!event) notFound();
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-xl font-bold">{event.title}</h2>
        <p className="text-muted mt-1 text-sm">Content access only. Fee, capacity, college approval and slots are not editable here.</p>
      </div>
      <EventContentForm event={event} />
      <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={`/staff/events/${id}/registrations`}>View registrations</Link>
      <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={`/staff/events/${id}/fixtures`}>Manage fixtures and scores</Link>
    </section>
  );
}
