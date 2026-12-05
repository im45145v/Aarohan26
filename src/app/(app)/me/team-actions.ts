"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/server/current-user";
import {
  declineInvitation,
  disbandTeam,
  inviteMember,
  joinTeam,
  leaveTeam,
  RegistrationError,
  submitTeam,
} from "@/server/registration";

const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("submit"), teamId: z.string() }),
  z.object({ kind: z.literal("disband"), teamId: z.string() }),
  z.object({ kind: z.literal("leave"), teamId: z.string() }),
  z.object({ kind: z.literal("remove"), teamId: z.string(), memberId: z.string() }),
  z.object({ kind: z.literal("invite"), teamId: z.string(), email: z.string() }),
  z.object({ kind: z.literal("decline"), teamId: z.string() }),
  z.object({ kind: z.literal("accept"), code: z.string() }),
]);
export async function manageTeam(input: unknown): Promise<{ ok?: boolean; message: string }> {
  const user = await currentUser();
  if (!user) return { message: "Please sign in again." };
  const parsed = actionSchema.safeParse(input);
  if (!parsed.success) return { message: "Check your details." };
  if (!(await consumeRateLimit(`team-actions:${user.id}`, 30, 60_000)))
    return { message: "Too many team changes. Try again shortly." };
  try {
    const data = parsed.data;
    switch (data.kind) {
      case "submit": {
        const result = await submitTeam(user, data.teamId);
        revalidatePath("/me");
        return {
          ok: true,
          message:
            result.status === "confirmed"
              ? "Team confirmed."
              : result.status === "pending_college_approval"
                ? "Waiting for college approval."
                : "Ready to pay when payments are available.",
        };
      }
      case "disband":
        await disbandTeam(user, data.teamId);
        break;
      case "leave":
        await leaveTeam(user, data.teamId);
        break;
      case "remove":
        await leaveTeam(user, data.teamId, data.memberId);
        break;
      case "invite":
        await inviteMember(user, data.teamId, data.email);
        break;
      case "decline":
        await declineInvitation(user, data.teamId);
        break;
      case "accept":
        await joinTeam(user, data.code);
        break;
    }
    revalidatePath("/me");
    return { ok: true, message: "Saved." };
  } catch (error) {
    if (error instanceof RegistrationError) return { message: error.message };
    if (error instanceof z.ZodError)
      return { message: error.issues[0]?.message ?? "Check your details." };
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000)
      return { message: "You already have a registration for this event." };
    throw error;
  }
}
