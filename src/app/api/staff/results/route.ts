import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Result } from "@/models/Result";
import { currentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";
const schema = z.object({
  eventId: z.string().regex(/^[a-f\d]{24}$/i),
  placings: z.array(z.object({
    rank: z.number().int().min(1).max(3),
    teamId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    userId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    collegeId: z.string().regex(/^[a-f\d]{24}$/i),
  })).min(1).max(10),
});

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid result." }, { status: 400 });
  if (!can(user, "score:edit", { eventId: parsed.data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const before = await Result.findOne({ eventId: parsed.data.eventId }).lean();
  const result = await Result.findOneAndUpdate(
    { eventId: parsed.data.eventId },
    { $set: { placings: parsed.data.placings } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  await AuditLog.create({
    actorId: user.id,
    action: "result.updated",
    entityType: "Result",
    entityId: result._id,
    before,
    after: result,
  });
  return NextResponse.json({ result });
}
