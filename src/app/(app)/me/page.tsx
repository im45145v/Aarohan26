import Link from "next/link";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shell/empty-state";
import { currentUser } from "@/server/current-user";
import { getColleges } from "@/server/colleges";
import { User } from "@/models/User";
import { ProfileForm, type ProfileValues } from "./profile-form";
import { logout } from "./actions";
import { getMyRegistrations } from "@/server/my-registrations";
import { InvitationControls, TeamControls } from "./team-controls";
import { findClashes } from "@/lib/schedule";

export const dynamic = "force-dynamic";
export default async function MePage() {
  const user = await currentUser();
  if (!user)
    return (
      <EmptyState
        icon={UserRound}
        title="Your profile is empty"
        description="Sign in to keep your profile and future tickets together."
      >
        <Button asChild size="sm">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </EmptyState>
    );
  const record = await User.findById(user.id).select("+idDocKey").lean();
  if (!record) return null;
  const colleges = await getColleges();
  const mine = await getMyRegistrations(user.id);
  const values: ProfileValues = {
    name: record.name || "",
    email: record.email,
    collegeId: record.collegeId?.toString() || "",
    programme: record.programme || "",
    batch: record.batch || "",
    phone: record.phone || "",
    gender: record.gender || "",
    rollNumber: record.rollNumber || "",
    tshirtSize: record.tshirtSize || "",
    emergencyName: record.emergencyContact?.name || "",
    emergencyPhone: record.emergencyContact?.phone || "",
    emergencyRelation: record.emergencyContact?.relation || "",
    acceptedTerms: Boolean(record.consent?.terms && record.consent?.privacy),
    marketing: Boolean(record.consent?.marketing),
    hasId: Boolean(record.idDocKey),
  };
  return (
    <div className="mx-auto max-w-[720px]">
      <h2 className="text-xl font-bold">Your profile</h2>
      <p className="text-muted mt-1">
        Only your name and college are needed to get started. Add anything else when you need it.
      </p>
      <section className="mt-6">
        <h3 className="font-bold">Registrations</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm">
            <a href="/api/ics/my-events">Download my schedule</a>
          </Button>
        </div>
        {(() => {
          const clashes = findClashes(
            mine.registrations
              .filter((registration) =>
                ["confirmed", "pending_payment", "pending_college_approval"].includes(
                  registration.status,
                ),
              )
              .map((registration) => ({ slots: registration.slots })),
          );
          return clashes.length > 0 ? (
            <p className="rounded-card border-featured bg-panel mt-3 border p-3 text-sm">
              Clash warning: {clashes.length} pair{clashes.length === 1 ? "" : "s"} of registrations
              overlap.
            </p>
          ) : null;
        })()}
        {mine.registrations.length === 0 && (
          <p className="text-muted mt-2 text-sm">You have no registrations yet.</p>
        )}
        {mine.registrations.map((registration) => (
          <article key={registration.id} className="rounded-card bg-surface mt-3 border p-4">
            <h4 className="font-bold">
              {registration.slug ? (
                <Link className="text-accent" href={`/events/${registration.slug}`}>
                  {registration.title}
                </Link>
              ) : (
                registration.title
              )}
            </h4>
            <Badge
              className="mt-2"
              variant={registration.status === "confirmed" ? "default" : "outline"}
            >
              {(
                {
                  draft: "Draft",
                  confirmed: "Confirmed",
                  pending_college_approval: "Waiting for college approval",
                  pending_payment: "Pending payment",
                  cancelled: "Cancelled",
                } as Record<string, string>
              )[registration.status] ?? registration.status}
            </Badge>
            {registration.slug && (
              <a
                href={`/api/ics/event/${registration.slug}`}
                className="text-accent ml-3 inline-flex min-h-11 items-center text-sm font-bold"
              >
                Add event
              </a>
            )}
            {registration.team && registration.status !== "cancelled" && (
              <TeamControls team={registration.team} userId={user.id} />
            )}
          </article>
        ))}
      </section>
      <section className="mt-6">
        <h3 className="font-bold">Invitations</h3>
        {mine.invitations.length === 0 && (
          <p className="text-muted mt-2 text-sm">No invitations yet.</p>
        )}
        {mine.invitations.map((invitation) => (
          <article key={invitation.id} className="rounded-card bg-surface mt-3 border p-4">
            <p className="font-semibold">
              {invitation.name} · {invitation.event}
            </p>
            <InvitationControls id={invitation.id} code={invitation.code} />
          </article>
        ))}
      </section>
      <ProfileForm values={values} colleges={colleges} />
      <form action={logout} className="mt-6">
        <Button variant="secondary" size="sm">
          Sign out
        </Button>
      </form>
    </div>
  );
}
