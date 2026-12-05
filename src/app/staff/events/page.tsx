import Link from "next/link";
import { notFound } from "next/navigation";
import { can, getEventManagerEventIds } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { listStaffEvents } from "@/server/staff";

export default async function StaffEventsPage() {
  const user = await currentUser();
  if (
    !user ||
    (!can(user, "event:create") &&
      !getEventManagerEventIds(user).some((eventId) =>
        can(user, "registration:list", { eventId }),
      ))
  )
    notFound();
  const events = await listStaffEvents(user);
  return (
    <section>
      <h2 className="text-xl font-bold">Assigned events</h2>
      <p className="text-muted mt-1 text-sm">Your server-side event grants determine which entries are shown.</p>
      {events.length === 0 && <p className="text-muted mt-4 text-sm">No events are assigned to your account.</p>}
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {events.map((event) => (
          <li key={event.id} className="rounded-card bg-surface border-hairline border p-4">
            <h3 className="font-bold">{event.title}</h3>
            <p className="text-muted mt-1 text-sm">{event.status} · registration closes {event.regCloseAt ? `${new Date(event.regCloseAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : "To be announced"}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={`/staff/events/${event.id}`}>Manage content</Link>
              <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={`/staff/events/${event.id}/registrations`}>Registrations</Link>
              <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={`/staff/teams?eventId=${event.id}`}>Teams</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
