import { inviteSchema } from "./registration-rules";

export function safeReturnPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 120) return undefined;
  const join = /^\/join\/([a-z0-9]{8})$/i.exec(value);
  if (join) {
    const code = inviteSchema.safeParse(join[1]);
    return code.success ? `/join/${code.data}` : undefined;
  }
  return /^\/events\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : undefined;
}
