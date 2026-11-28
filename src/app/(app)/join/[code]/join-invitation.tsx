"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  beginRegistration,
  type RegistrationActionResult,
} from "@/app/(app)/events/registration-actions";
import { MissingFields } from "@/components/events/missing-fields";

export function JoinInvitation({ code, eventId }: { code: string; eventId: string }) {
  const [result, setResult] = useState<RegistrationActionResult>({});
  const [pending, start] = useTransition();
  const [joined, setJoined] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  function review() {
    start(async () => {
      setResult(await beginRegistration({ kind: "preview", eventId }));
      setReviewed(true);
    });
  }
  return (
    <div className="mt-5 space-y-3">
      {!reviewed && (
        <Button disabled={pending} onClick={review}>
          Review invitation
        </Button>
      )}
      {reviewed && !!result.missing?.length && (
        <MissingFields
          missing={result.missing}
          eventId={eventId}
          colleges={result.colleges ?? []}
          needsTerms={!!result.needsTerms}
          onSaved={review}
        />
      )}
      {reviewed && !!result.clashes?.length && (
        <p role="status" className="text-offline text-sm">
          This overlaps with {result.clashes.join(", ")}. You can still continue.
        </p>
      )}
      {!joined && reviewed && result.ok && (
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await beginRegistration({ kind: "join", code, eventId });
              setResult(result);
              setJoined(!!result.ok);
            })
          }
        >
          Accept invitation
        </Button>
      )}
      {result.message && (
        <p role="status" className="text-sm">
          {result.message}
        </p>
      )}
      {reviewed && !result.ok && !result.missing?.length && (
        <Button size="sm" variant="secondary" disabled={pending} onClick={review}>
          Try again
        </Button>
      )}
      <p className="text-sm">
        <Link
          className="text-accent underline"
          href={`/sign-in?next=${encodeURIComponent(`/join/${code}`)}`}
        >
          Sign in
        </Link>{" "}
        ·{" "}
        <Link className="text-accent underline" href="/me">
          Me
        </Link>
      </p>
    </div>
  );
}
