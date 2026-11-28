import { collegeApprovalRoute } from "@/server/college-approval-route";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return collegeApprovalRoute(request, (await context.params).id, "registration");
}
