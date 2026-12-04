import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { Team } from "@/models/Team";
import { currentUser } from "@/server/current-user";
import { getStaffTeam } from "@/server/staff";
import { staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  return staffJson(async () => {
    const team = await getStaffTeam(user, id);
    const persisted = await Team.findById(id).select("collegeId").lean();
    if (!can(user, "export:college", {
      collegeId: persisted?.collegeId ? String(persisted.collegeId) : undefined,
    })) {
      return {
        ...team,
        members: team.members.map((member: (typeof team.members)[number]) => ({
          ...member, paymentStatus: undefined,
        })),
      };
    }
    return team;
  });
}
