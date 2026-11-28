import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getEventManagerEventIds, getPocCollegeIds, hasRole } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { College } from "@/models/College";
import { Types } from "mongoose";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/sign-in?next=%2Fstaff");
  const managerEvents = getEventManagerEventIds(user);
  const pocCollegeIds = getPocCollegeIds(user);
  const isAdmin = can(user, "role:assign");
  const canManageEvents = managerEvents.some((eventId) =>
    can(user, "registration:list", { eventId }),
  );
  const canManageCollege = pocCollegeIds.some((collegeId) =>
    can(user, "registration:list", { collegeId }),
  );
  const canScan = isAdmin || hasRole(user, "volunteer") || managerEvents.some((eventId) =>
    can(user, "checkin:scan", { eventId }),
  );
  if (!isAdmin && !canManageEvents && !canManageCollege && !hasRole(user, "volunteer"))
    redirect("/me");
  const colleges = canManageCollege
    ? await College.find({ _id: { $in: pocCollegeIds } })
        .select("name")
        .sort({ name: 1 })
        .lean<{ _id: Types.ObjectId; name: string }[]>()
    : [];
  const links = [
    ...(isAdmin
      ? [
          { href: "/staff/admin", label: "Admin" },
          { href: "/staff/admin/roles", label: "Roles" },
          { href: "/staff/admin/registrations", label: "Registrations" },
          { href: "/staff/admin/finance", label: "Finance" },
          { href: "/staff/admin/audit", label: "Audit log" },
          { href: "/staff/admin/config", label: "Fest configuration" },
          { href: "/staff/announcements", label: "Announcements" },
          { href: "/staff/moderation", label: "Chat moderation" },
        ]
      : []),
    ...(!isAdmin && canManageEvents
      ? [
          { href: "/staff/announcements", label: "Announcements" },
          { href: "/staff/moderation", label: "Chat moderation" },
        ]
      : []),
    ...(canScan ? [{ href: "/staff/scan", label: "Check-in scanner" }] : []),
    ...(canManageEvents
      ? [
          { href: "/staff/events", label: "My events" },
          { href: "/staff/teams", label: "Teams" },
        ]
      : []),
    ...(canManageCollege
      ? [
          { href: "/staff/college", label: "College overview" },
          { href: "/staff/college/participants", label: "Participants" },
          { href: "/staff/college/teams", label: "College teams" },
          { href: "/staff/college/approvals", label: "Approvals" },
          { href: "/staff/college/schedule", label: "Schedule" },
        ]
      : []),
  ];
  return (
    <div className="mx-auto w-full max-w-[1312px] px-4 pb-12 pt-6 lg:px-8">
      <header className="rounded-card bg-surface border-hairline mb-6 border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-accent text-xs font-bold uppercase tracking-wide">Aarohan26 staff</p>
            <h1 className="text-xl font-bold">
              {canManageCollege ? colleges.map((college) => college.name).join(" · ") : "Staff workspace"}
            </h1>
          </div>
          <Link className="text-accent min-h-11 inline-flex items-center text-sm font-semibold" href="/me">
            Back to Me
          </Link>
        </div>
        {links.length > 0 && (
          <nav aria-label="Staff sections" className="mt-4 flex flex-wrap gap-2">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="border-hairline bg-surface hover:bg-tint inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {children}
    </div>
  );
}
