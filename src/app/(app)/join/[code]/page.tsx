import { notFound } from "next/navigation";
import { inviteSchema } from "@/lib/registration-rules";
import { getInvitationPreview } from "@/server/my-registrations";
import { JoinInvitation } from "./join-invitation";

export const dynamic = "force-dynamic";
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const parsed = inviteSchema.safeParse((await params).code);
  if (!parsed.success) notFound();
  const invitation = await getInvitationPreview(parsed.data);
  if (!invitation) notFound();
  return (
    <div className="rounded-hero bg-surface mx-auto max-w-md border p-5">
      <h2 className="text-xl font-bold">Join {invitation.name}</h2>
      <p className="text-muted mt-2">
        {invitation.title} · Everyone must be from the same college.
      </p>
      <JoinInvitation code={parsed.data} eventId={invitation.eventId} />
    </div>
  );
}
