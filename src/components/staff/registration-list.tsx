import Link from "next/link";
import { NudgeButton } from "./nudge-button";

type Registration = {
  id: string;
  status: string;
  checkedInAt?: Date | null;
  paymentStatus?: string;
  user: { name: string; email: string; phone: string; gender?: string; programme?: string; batch?: string; rollNumber?: string; tshirtSize?: string } | null;
  college: { name: string } | null;
  event: { title: string } | null;
  team: { id: string; name: string; checkedIn?: number; total?: number } | null;
};

function paginationUrl(current: URLSearchParams, page: number) {
  const next = new URLSearchParams(current);
  next.set("page", String(page));
  return `?${next.toString()}`;
}

export function RegistrationList({
  rows,
  total,
  page,
  pageSize,
  searchParams,
  showCollege = true,
  showPaymentFilter = true,
  showCollegeProfile = false,
  events = [],
  colleges = [],
}: {
  rows: Registration[];
  total: number;
  page: number;
  pageSize: number;
  searchParams: URLSearchParams;
  showCollege?: boolean;
  showPaymentFilter?: boolean;
  showCollegeProfile?: boolean;
  events?: Array<{ id: string; title: string }>;
  colleges?: Array<{ id: string; name: string }>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="space-y-4">
      <form method="get" className="rounded-card bg-surface border-hairline grid gap-2 border p-3 sm:grid-cols-2 lg:grid-cols-4">
        {searchParams.get("scope") === "college" && (
          <input type="hidden" name="scope" value="college" />
        )}
        {events.length > 0 && (
          <label className="text-xs font-medium">
            Event
            <select name="eventId" defaultValue={searchParams.get("eventId") ?? ""} className="border-input-border bg-surface mt-1 min-h-10 w-full rounded-lg border px-2 text-sm">
              <option value="">All events</option>
              {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
            </select>
          </label>
        )}
        {showCollege && colleges.length > 0 && (
          <label className="text-xs font-medium">
            College
            <select name="collegeId" defaultValue={searchParams.get("collegeId") ?? ""} className="border-input-border bg-surface mt-1 min-h-10 w-full rounded-lg border px-2 text-sm">
              <option value="">All colleges</option>
              {colleges.map((college) => <option key={college.id} value={college.id}>{college.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs font-medium">
          Search name/email
          <input name="q" defaultValue={searchParams.get("q") ?? ""} className="border-input-border mt-1 min-h-10 w-full rounded-lg border px-2 text-sm" />
        </label>
        <label className="text-xs font-medium">
          Status
          <select name="status" defaultValue={searchParams.get("status") ?? ""} className="border-input-border bg-surface mt-1 min-h-10 w-full rounded-lg border px-2 text-sm">
            <option value="">All statuses</option>
            {["draft", "pending_college_approval", "pending_payment", "confirmed", "cancelled", "refunded"].map((status) => (
              <option key={status} value={status}>{status.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
        {showPaymentFilter && (
          <label className="text-xs font-medium">
            Payment status
            <select name="payment" defaultValue={searchParams.get("payment") ?? ""} className="border-input-border bg-surface mt-1 min-h-10 w-full rounded-lg border px-2 text-sm">
              <option value="">All payment states</option>
              {["paid", "pending", "free", "refunded"].map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
        )}
        <button className="bg-court-blue text-on-accent min-h-10 self-end rounded-full px-4 text-sm font-bold">Apply filters</button>
      </form>

      <p className="text-muted text-sm">{total} registration{total === 1 ? "" : "s"} · page {page} of {pages}</p>
      {rows.length === 0 && (
        <div className="rounded-card bg-surface border-hairline p-5">
          <h2 className="font-bold">No registrations found</h2>
          <p className="text-muted mt-1 text-sm">Try clearing a filter or search term.</p>
        </div>
      )}
      <ul className="space-y-3">
        {rows.map((registration) => (
          <li key={registration.id} className="rounded-card bg-surface border-hairline border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">
                  <Link className="text-accent underline-offset-2 hover:underline" href={`/staff/registrations/${registration.id}`}>
                    {registration.user?.name || "Unnamed participant"}
                  </Link>
                </h2>
                <p className="text-muted mt-1 text-sm">{registration.user?.email}</p>
                {registration.user?.phone && <p className="text-muted text-sm">{registration.user.phone}</p>}
                {showCollegeProfile && (
                  <p className="text-muted mt-1 text-xs">
                    {[registration.user?.gender, registration.user?.programme, registration.user?.batch, registration.user?.rollNumber, registration.user?.tshirtSize ? `T-shirt ${registration.user.tshirtSize}` : ""].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <span className="bg-tint rounded-full px-3 py-1 text-xs font-semibold">{registration.status.replaceAll("_", " ")}</span>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-muted text-xs">Event</dt><dd>{registration.event?.title ?? "—"}</dd></div>
              {showCollege && <div><dt className="text-muted text-xs">College</dt><dd>{registration.college?.name ?? "—"}</dd></div>}
              <div><dt className="text-muted text-xs">Team</dt><dd>{registration.team ? `${registration.team.name}${registration.team.total ? ` · ${registration.team.checkedIn ?? 0} of ${registration.team.total} checked in` : ""}` : "Individual"}</dd></div>
              {registration.paymentStatus && <div><dt className="text-muted text-xs">Payment status</dt><dd>{registration.paymentStatus}</dd></div>}
              <div><dt className="text-muted text-xs">Check-in</dt><dd>{registration.checkedInAt ? "Checked in" : "—"}</dd></div>
            </dl>
            {showCollegeProfile && registration.status === "pending_payment" && (
              <div className="mt-2">
                <NudgeButton targetType="registration" targetId={registration.id} template="complete_payment" />
              </div>
            )}
          </li>
        ))}
      </ul>
      <nav aria-label="Registration pages" className="flex items-center justify-between">
        {page > 1 ? <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={paginationUrl(searchParams, page - 1)}>Previous</Link> : <span />}
        {page < pages ? <Link className="text-accent min-h-11 inline-flex items-center font-semibold" href={paginationUrl(searchParams, page + 1)}>Next</Link> : <span />}
      </nav>
    </div>
  );
}
