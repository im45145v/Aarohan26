import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { RegistrationList } from "@/components/staff/registration-list";
import { currentUser } from "@/server/current-user";
import { listStaffRegistrations } from "@/server/staff";

export default async function EventRegistrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await currentUser();
  const [{ id }, paramsQuery] = await Promise.all([params, searchParams]);
  if (!user || !can(user, "registration:list", { eventId: id })) notFound();
  const query = { ...paramsQuery, eventId: id };
  const result = await listStaffRegistrations(user, query);
  const urlParams = new URLSearchParams(
    Object.fromEntries(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]))),
  );
  return (
    <section>
      <h2 className="text-xl font-bold">Event registrations</h2>
      <p className="text-muted mt-1 text-sm">Why you can see this: your grant covers this event. Payment details are not shown to event managers.</p>
      <a className="bg-court-blue text-on-accent mt-4 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold" href={`/api/staff/export?${new URLSearchParams(urlParams).toString()}`}>Export CSV</a>
      <div className="mt-4">
        <RegistrationList
          rows={result.rows}
          total={result.total}
          page={result.page}
          pageSize={result.pageSize}
          searchParams={urlParams}
          showCollege={false}
          showPaymentFilter={false}
        />
      </div>
    </section>
  );
}
