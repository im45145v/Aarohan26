import { ModerationQueue } from "@/components/staff/moderation-queue";
import { currentUser } from "@/server/current-user";
import { notFound } from "next/navigation";
import { can, getEventManagerEventIds } from "@/lib/authz";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chat moderation" };

export default async function ModerationPage() {
  const user = await currentUser();
  if (!user || (!can(user, "chat:delete", {}) && !getEventManagerEventIds(user).some((eventId) => can(user, "chat:delete", { chat: { kind: "event", eventId, isMember: true } })))) notFound();
  return (
    <section className="mx-auto max-w-[800px]">
      <h2 className="mb-4 text-xl font-bold">Chat reports</h2>
      <ModerationQueue />
    </section>
  );
}
