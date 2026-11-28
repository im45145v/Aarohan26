import { notFound } from "next/navigation";
import { can, getPocCollegeIds } from "@/lib/authz";
import { currentUser } from "@/server/current-user";

export default async function CollegeStaffLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user || !getPocCollegeIds(user).some((collegeId) => can(user, "registration:list", { collegeId })))
    notFound();
  return children;
}
