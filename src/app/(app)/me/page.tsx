import Link from "next/link";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shell/empty-state";
import { currentUser } from "@/server/current-user";
import { getColleges } from "@/server/colleges";
import { User } from "@/models/User";
import { ProfileForm, type ProfileValues } from "./profile-form";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { getMyRegistrations } from "@/server/my-registrations";
import { InvitationControls, TeamControls } from "./team-controls";
import { findClashes } from "@/lib/schedule";
import { getMyReceipts } from "@/server/payments/receipts";
import { formatMoney } from "@/lib/money";
import { CheckoutButton } from "@/components/payments/checkout-button";
import { PushOptIn } from "@/components/chat/push-opt-in";
import { Star } from "@/models/Star";
import { canAccessStaff } from "@/lib/authz";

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
  const receipts = await getMyReceipts(user.id);
  const [followingCount, confirmedCount] = await Promise.all([
    Star.countDocuments({ userId: user.id, following: true }),
    Promise.resolve(mine.registrations.filter((row) => row.status === "confirmed").length),
  ]);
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
      {canAccessStaff(user) && (
        <section className="rounded-card bg-surface border-hairline mt-5 border p-4">
          <h3 className="font-bold">Staff tools</h3>
          <p className="text-muted mt-1 text-sm">Open the staff workspace for the scope granted to your account.</p>
          <Button asChild size="sm" className="mt-3">
            <Link href="/staff">Open staff workspace</Link>
          </Button>
        </section>
      )}
      <section className="mt-6">
        <h3 className="font-bold">Registrations</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm">
            <a href="/api/ics/my-events">Download my schedule</a>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/me/tickets">My tickets</Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/me/certificates">My certificates</Link>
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
                  refunded: "Refunded",
                } as Record<string, string>
              )[registration.status] ?? registration.status}
            </Badge>
            {registration.status === "pending_payment" && registration.paidAt && registration.team && (
              <p className="text-muted mt-2 text-sm" role="status">
                Payment received. Waiting for all team members to pay.
              </p>
            )}
            {registration.status === "pending_payment" &&
              !registration.paidAt &&
              (!registration.team ||
                registration.team.paymentMode === "split" ||
                registration.team.captain) && (
                <CheckoutButton
                  label={registration.title}
                  {...(registration.team?.paymentMode === "captain" && registration.team.captain
                    ? { teamId: registration.team.id }
                    : { registrationId: registration.id })}
                />
              )}
            {registration.status === "pending_payment" &&
              registration.team?.paymentMode === "captain" &&
              !registration.team.captain && (
                <p className="text-muted mt-2 text-sm">The team captain will pay for this entry.</p>
              )}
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
      <section className="mt-6">
        <h3 className="font-bold">Receipts</h3>
        {receipts.length === 0 && (
          <p className="text-muted mt-2 text-sm">Payment receipts will appear here after checkout.</p>
        )}
        <ul className="mt-2 space-y-2">
          {receipts.map((receipt) => (
            <li
              key={receipt.id}
              className="rounded-card bg-surface flex flex-wrap items-center justify-between gap-3 border p-3 text-sm"
            >
              <div>
                <p className="font-semibold">{receipt.eventTitles.join(", ")}</p>
                <p className="text-muted mt-1 text-xs">
                  {receipt.receiptNo} · {receipt.status.replaceAll("_", " ")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold">{formatMoney(receipt.amountPaise)}</span>
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/orders/${receipt.id}/receipt`}>View</Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-6">
        <h3 className="font-bold">Notifications</h3>
        <p className="text-muted mt-1 text-sm">Choose whether you want announcements and event reminders on this device.</p>
        <PushOptIn eligible={followingCount >= 3 || confirmedCount > 0} />
      </section>
      {canAccessStaff(user) && (
        <section className="mt-6">
          <h3 className="font-bold">Staff</h3>
          <a className="text-accent mt-2 inline-flex min-h-11 items-center text-sm font-bold" href="/staff">Open staff workspace →</a>
        </section>
      )}
      <ProfileForm userId={user.id} values={values} colleges={colleges} />
      <SignOutButton userId={user.id} />
    </div>
  );
}
