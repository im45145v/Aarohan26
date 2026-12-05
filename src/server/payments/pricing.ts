import { z } from "zod";

const paise = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const priceInput = z.union([
  z.object({
    participation: z.literal("solo"),
    feePaise: paise,
  }),
  z.object({
    participation: z.literal("team"),
    feePaise: paise,
    feeUnit: z.enum(["per_person", "per_team"]),
    teamPayment: z.literal("captain"),
    memberCount: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  }),
  z.object({
    participation: z.literal("team"),
    teamPayment: z.literal("split"),
    feeUnit: z.enum(["per_person", "per_team"]),
    sharePaise: paise,
  }),
]);

/** Computes a price from server-loaded event and team data; never pass client prices here. */
export function calculatePrice(input: unknown): number {
  const parsed = priceInput.parse(input);
  if (parsed.participation === "solo") return parsed.feePaise;
  if (parsed.teamPayment === "split") return parsed.sharePaise;
  const amount =
    parsed.feeUnit === "per_person" ? parsed.feePaise * parsed.memberCount : parsed.feePaise;
  if (!Number.isSafeInteger(amount)) throw new RangeError("Price exceeds safe integer paise.");
  return amount;
}

export function calculateTax(basePaise: number, gstRateBps: number): number {
  const parsed = z.object({
    basePaise: paise,
    gstRateBps: z.number().int().min(1).max(10_000),
  }).parse({ basePaise, gstRateBps });
  const taxPaise = Math.round((parsed.basePaise * parsed.gstRateBps) / 10_000);
  if (!Number.isSafeInteger(taxPaise)) throw new RangeError("Tax exceeds safe integer paise.");
  return taxPaise;
}
