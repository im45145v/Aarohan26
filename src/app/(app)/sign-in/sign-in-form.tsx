"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requestCode, verifyCode, type LoginState } from "./actions";

const initial: LoginState = { step: "email" };
const input =
  "mt-2 min-h-11 w-full rounded-card border border-input-border bg-surface px-3 text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function SignInForm({ next }: { next?: string }) {
  const [requestState, request, requestPending] = useActionState(requestCode, initial);
  const [verifyState, verify, verifyPending] = useActionState(verifyCode, initial);
  const codeStep = requestState.step === "code";
  return (
    <div className="rounded-hero bg-surface mx-auto max-w-md border p-5">
      <h2 className="text-xl font-bold">Sign in</h2>
      <p className="text-muted mt-2 text-sm">
        Sign in to keep your profile and future tickets together. You retain ownership of your data.
      </p>
      <form action={request} className="mt-6">
        <label htmlFor="email" className="font-semibold">
          Email address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={requestState.email}
          className={input}
        />
        <p className="text-muted mt-1 text-xs">We send your one-time code here.</p>
        <Button size="sm" className="mt-4" disabled={requestPending}>
          {codeStep ? "Resend code" : "Send one-time code"}
        </Button>
      </form>
      {requestState.message && (
        <p role="status" className="text-muted mt-3 text-sm">
          {requestState.message}
        </p>
      )}
      {codeStep && (
        <form action={verify} className="mt-6">
          <input type="hidden" name="email" value={requestState.email} />
          {next && <input type="hidden" name="next" value={next} />}
          <label htmlFor="code" className="font-semibold">
            One-time code
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            className={`${input} text-2xl tracking-[0.3em]`}
          />
          <p className="text-muted mt-1 text-xs">Enter the six digits from your email.</p>
          <Button className="mt-4" size="sm" disabled={verifyPending}>
            Sign in
          </Button>
          {verifyState.message && (
            <p role="alert" className="text-error mt-3 text-sm">
              {verifyState.message}
            </p>
          )}
          <p className="text-muted mt-5 text-xs">
            By signing in you accept the <Link className="text-accent underline" href="/terms">terms</Link> and <Link className="text-accent underline" href="/privacy">privacy notice</Link>.
          </p>
        </form>
      )}
    </div>
  );
}
