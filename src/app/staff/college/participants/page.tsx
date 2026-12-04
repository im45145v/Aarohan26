import { notFound } from "next/navigation";
import { RegistrationList } from "@/components/staff/registration-list";
import { currentUser } from "@/server/current-user";
import { listRegistrationFilterOptions, listStaffRegistrations } from "@/server/staff";

export default async function CollegeParticipantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await currentUser();
  if (!user) notFound();
  const params = await searchParams;
  const [result, options] = await Promise.all([
    listStaffRegistrations(user, params),
    listRegistrationFilterOptions(user),
  ]);
  const urlParams = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]))),
  );
  const exportParams = new URLSearchParams(urlParams);
  exportParams.set("scope", "college");
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">College participants</h2>
          <p className="text-muted mt-1 text-sm">Why you can see this: your database role grant scopes every row to your college. No ID uploads or emergency contacts are included.</p>
        </div>
        <a className="bg-court-blue text-on-accent min-h-11 inline-flex items-center rounded-full px-4 text-sm font-bold" href={`/api/staff/export?${exportParams}`}>Export my college CSV</a>
      </div>
      <div className="mt-5">
        <RegistrationList
          rows={result.rows}
          total={result.total}
          page={result.page}
          pageSize={result.pageSize}
          searchParams={urlParams}
          showCollege={false}
          showCollegeProfile
          events={options.events}
        />
      </div>
    </section>
  );
}
