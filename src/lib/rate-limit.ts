import { createHash } from "node:crypto";
import { RateLimit } from "@/models/RateLimit";

/** Fixed-window counters are shared across serverless instances and expire automatically. */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const id = createHash("sha256").update(`${key}:${bucket}`).digest("hex");
  await RateLimit.init();
  const row = await RateLimit.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * windowMs) } },
    { upsert: true, returnDocument: "after" },
  );
  return row.count <= limit;
}
