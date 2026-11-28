import { notFound } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { getStaffRegistration } from "@/server/staff";

export default async function StaffRegistrationDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await currentUser();
  if (!user) notFound();
  const { id } = await params;
  let registration;
  try {
    registration = await getStaffRegistration(user, id);
  } catch {
    notFound();
  }
  if (!registration) notFound();
  return (
    <article className="rounded-card bg-surface border-hairline mx-auto max-w-2xl border p-5">
      <h2 className="text-xl font-bold">Registration details</h2>
      <p className="text-muted mt-1 text-sm">Why you can see this: your grant matches this registration’s event or college.</p>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
        <div><dt className="text-muted text-xs">Participant</dt><dd className="font-semibold">{registration.user?.name}</dd></div>
        <div><dt className="text-muted text-xs">Email</dt><dd>{registration.user?.email}</dd></div>
        <div><dt className="text-muted text-xs">Phone</dt><dd>{registration.user?.phone || "—"}</dd></div>
        <div><dt className="text-muted text-xs">College</dt><dd>{registration.college?.name || "—"}</dd></div>
        <div><dt className="text-muted text-xs">Event</dt><dd>{registration.event?.title || "—"}</dd></div>
        <div><dt className="text-muted text-xs">Team</dt><dd>{registration.team?.name || "Individual"}</dd></div>
        <div><dt className="text-muted text-xs">Registration status</dt><dd>{registration.status.replaceAll("_", " ")}</dd></div>
        {registration.paymentStatus && <div><dt className="text-muted text-xs">Payment status</dt><dd>{registration.paymentStatus}</dd></div>}
        <div><dt className="text-muted text-xs">Check-in</dt><dd>{registration.checkedInAt ? "Checked in" : "—"}</dd></div>
      </dl>
    </article>
  );
}
