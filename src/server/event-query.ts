import { z } from "zod";
import { filterSchema } from "@/server/events";
import { getServerEnv } from "@/lib/env";

export type Query = Record<string, string | string[] | undefined>;
export function parseEventQuery(query: Query) {
  const keys = [
    "day",
    "sport",
    "category",
    "participation",
    "price",
    "venue",
    "open",
    "q",
    "view",
    "mine",
    "following",
  ] as const;
  const input = Object.fromEntries(
    keys.flatMap((key) => {
      const value = query[key];
      return typeof value === "string" && value.trim() ? [[key, value]] : [];
    }),
  );
  const parsed = filterSchema.safeParse(input);
  const mode = query.mode === "sport" ? "sport" : "all";
  const mockNow =
    getServerEnv().ALLOW_MOCK_NOW &&
    typeof query.mockNow === "string" &&
    z.iso.datetime({ offset: true }).safeParse(query.mockNow).success
      ? query.mockNow
      : undefined;
  return { parsed, mode, mockNow };
}
