import { redirect } from "next/navigation";
import { can, getEventManagerEventIds, getPocCollegeIds, hasRole } from "@/lib/authz";
import { currentUser } from "@/server/current-user";

export default async function StaffPage() {
  const user = await currentUser();
  if (!user) redirect("/sign-in?next=%2Fstaff");
  if (can(user, "role:assign")) redirect("/staff/admin");
  if (getPocCollegeIds(user).some((collegeId) => can(user, "registration:list", { collegeId })))
    redirect("/staff/college");
  if (
    getEventManagerEventIds(user).some((eventId) =>
      can(user, "registration:list", { eventId }),
    )
  )
    redirect("/staff/events");
  if (hasRole(user, "volunteer"))
    redirect("/staff/scan");
  redirect("/me");
}
