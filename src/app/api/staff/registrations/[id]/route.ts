import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { getStaffRegistration } from "@/server/staff";
import { staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  return staffJson(async () => {
    const registration = await getStaffRegistration(user, id);
    if (!can(user, "export:college", { collegeId: registration.college?.id })) {
      return { ...registration, paymentStatus: undefined, paidAt: null };
    }
    return registration;
  });
}
