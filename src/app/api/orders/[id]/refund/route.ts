import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { refundOrder } from "@/server/payments/settlement";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!can(user, "refund:create")) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid refund request." }, { status: 400 });
  }
  const input =
    typeof body === "object" && body !== null
      ? { ...body, orderId: id, actorId: user.id }
      : { orderId: id, actorId: user.id };
  try {
    return NextResponse.json(await refundOrder(input));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Refund could not be started.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
