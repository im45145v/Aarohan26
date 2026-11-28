import { redirect } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { getColleges } from "@/server/colleges";
import { User } from "@/models/User";
import { WelcomeProfile } from "./welcome-profile";
import { safeReturnPath } from "@/lib/return-path";

export const dynamic = "force-dynamic";
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  const next = safeReturnPath((await searchParams).next);
  const record = await User.findById(user.id).select("name collegeId consent").lean();
  if (record?.name && record.collegeId && record.consent?.terms) redirect(next ?? "/me");
  return <WelcomeProfile colleges={await getColleges()} next={next} />;
}
