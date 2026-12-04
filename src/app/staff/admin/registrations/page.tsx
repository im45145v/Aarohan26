import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { RegistrationList } from "@/components/staff/registration-list";
import { currentUser } from "@/server/current-user";
import { listRegistrationFilterOptions, listStaffRegistrations } from "@/server/staff";
import { CompRegistrationForm } from "@/components/staff/comp-registration-form";

export default async function AdminRegistrationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await currentUser();
  if (!user || !can(user, "registration:list")) notFound();
  const params = await searchParams;
  const [result, options] = await Promise.all([
    listStaffRegistrations(user, params),
    listRegistrationFilterOptions(user),
  ]);
  const urlParams = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]))),
  );
  const exportQuery = new URLSearchParams(urlParams);
  exportQuery.set("scope", params.collegeId ? "college" : "event");
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Registrations</h2>
          <p className="text-muted mt-1 text-sm">Why you can see this: your admin grant provides fest-wide registration access.</p>
        </div>
        <a className="bg-court-blue text-on-accent min-h-11 inline-flex items-center rounded-full px-4 text-sm font-bold" href={`/api/staff/export?${exportQuery}`}>
          Export CSV
        </a>
      </div>
      <CompRegistrationForm events={options.events} colleges={options.colleges} />
      <div className="mt-5">
        <RegistrationList
          rows={result.rows}
          total={result.total}
          page={result.page}
          pageSize={result.pageSize}
          searchParams={urlParams}
          events={options.events}
          colleges={options.colleges}
        />
      </div>
    </section>
  );
}
