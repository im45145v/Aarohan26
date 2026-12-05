"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { RegistrationState } from "@/lib/registration-state";
import {
  beginRegistration,
  type RegistrationActionResult,
} from "@/app/(app)/events/registration-actions";
import { MissingFields } from "./missing-fields";

export function RegisterButton({
  state,
  eventId,
  eventSlug,
  participation,
  feeLabel,
}: {
  state: RegistrationState;
  eventId: string;
  eventSlug: string;
  participation: "solo" | "team";
  feeLabel: string;
}) {
  const [result, setResult] = useState<RegistrationActionResult>({});
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [pending, startTransition] = useTransition();
  const [previewed, setPreviewed] = useState(false);
  function preview() {
    setPreviewed(false);
    startTransition(async () => {
      setResult(await beginRegistration({ kind: "preview", eventId }));
      setPreviewed(true);
    });
  }
  function run(input: unknown) {
    startTransition(async () => {
      setResult(await beginRegistration(input));
    });
  }
  const reason =
    state === "closed"
      ? "Registration is closed."
      : state === "full"
        ? "This event is full."
        : state === "upcoming"
          ? "Registration has not opened yet."
          : null;
  return (
    <div>
      <Sheet
        onOpenChange={(open) => {
          if (open) preview();
        }}
      >
        <SheetTrigger asChild>
          <Button size="sm" disabled={Boolean(reason)}>
            Register
          </Button>
        </SheetTrigger>
        <SheetContent className="top-0 max-h-none overflow-y-auto rounded-none pt-[max(24px,env(safe-area-inset-top))]">
          <SheetHeader>
            <SheetTitle>Register for this event</SheetTitle>
            <SheetDescription>{feeLabel} · Estimate, final price at checkout.</SheetDescription>
          </SheetHeader>
          {pending && !previewed && (
            <p role="status" className="text-muted text-sm">
              Checking registration details...
            </p>
          )}
          {previewed && !!result.missing?.length && (
            <MissingFields
              missing={result.missing}
              eventId={eventId}
              colleges={result.colleges ?? []}
              needsTerms={!!result.needsTerms}
              onSaved={preview}
            />
          )}
          {previewed && result.warnings?.map((warning) => (
            <p key={warning} role="status" className="text-offline text-sm">
              {warning}
            </p>
          ))}
          {previewed && result.ok && !result.status && !result.inviteCode && !result.message && (
            <div className="mt-4 space-y-4">
              {!!result.clashes?.length && (
                <p role="status" className="text-offline text-sm">
                  This overlaps with {result.clashes.join(", ")}. You can still continue.
                </p>
              )}
              {participation === "solo" ? (
                <Button disabled={pending} onClick={() => run({ kind: "solo", eventId })}>
                  Confirm selection
                </Button>
              ) : (
                <>
                  <label className="block font-semibold">
                    Team name
                    <input
                      className="border-input-border rounded-card mt-2 min-h-11 w-full border px-3"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <Button
                    disabled={pending || !name.trim()}
                    onClick={() => run({ kind: "create", eventId, name })}
                  >
                    Create team
                  </Button>
                  <label className="block font-semibold">
                    Invite code
                    <input
                      className="border-input-border rounded-card mt-2 min-h-11 w-full border px-3 uppercase"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                    />
                  </label>
                  <Button
                    variant="secondary"
                    disabled={pending || !inviteCode.trim()}
                    onClick={() => run({ kind: "join", code: inviteCode, eventId })}
                  >
                    Join team
                  </Button>
                </>
              )}
            </div>
          )}
          {result.status && (
            <p role="status" className="mt-4 font-bold">
              {result.status === "confirmed"
                ? "Confirmed"
                : result.status === "pending_college_approval"
                  ? "Waiting for your college POC"
                  : "Registration saved. Continue to secure checkout from Me."}
            </p>
          )}
          {result.status === "pending_payment" && (
            <Link className="text-accent mt-2 inline-flex min-h-11 items-center underline" href="/me">
              Go to Me to pay
            </Link>
          )}
          {result.inviteCode && (
            <p role="status" className="mt-4">
              Team created. Share your invite code: <strong>{result.inviteCode}</strong>. Manage and
              submit your team from Me.{" "}
              <Link className="text-accent underline" href={`/join/${result.inviteCode}`}>
                Open invite link
              </Link>
            </p>
          )}
          {result.message && (
            <p role="status" className="mt-4">
              {result.message}
            </p>
          )}
          {previewed && result.message === "Sign in before registering." && (
            <Link
              className="text-accent inline-flex min-h-11 items-center font-semibold underline"
              href={`/sign-in?next=${encodeURIComponent(`/events/${eventSlug}`)}`}
            >
              Sign in
            </Link>
          )}
          {previewed &&
            result.message &&
            result.message !== "Sign in before registering." &&
            !result.ok &&
            !result.missing?.length && (
              <Button variant="secondary" size="sm" onClick={preview}>
                Try again
              </Button>
            )}
        </SheetContent>
      </Sheet>
      {reason && <p className="text-muted mt-2 text-sm">{reason}</p>}
    </div>
  );
}
