import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { currentUser } from "@/server/current-user";
import { Star } from "@/models/Star";
import { badOrigin, sameOrigin } from "@/server/request-origin";

const input = z.object({
  targetType: z.enum(["event", "sport"]),
  targetId: z.string().trim().min(1).max(100),
  following: z.boolean(),
});

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const parsed = input.safeParse(await request.json());
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid star selection." }, { status: 400 });
  await connectDb();
  if (parsed.data.following) {
    await Star.updateOne(
      { userId: user.id, targetType: parsed.data.targetType, targetId: parsed.data.targetId },
      {
        $setOnInsert: {
          userId: user.id,
          targetType: parsed.data.targetType,
          targetId: parsed.data.targetId,
        },
      },
      { upsert: true },
    );
  } else {
    await Star.deleteOne({
      userId: user.id,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
    });
  }
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ stars: [] });
  await connectDb();
  const rows = await Star.find({ userId: user.id }).lean<
    {
      targetType: "event" | "sport";
      targetId: string;
    }[]
  >();
  return NextResponse.json({
    stars: rows.map((row) => ({ targetType: row.targetType, targetId: row.targetId })),
  });
}
