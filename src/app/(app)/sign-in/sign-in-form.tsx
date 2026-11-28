"use client";
import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";

type LoginState = { step: "email" | "code"; email?: string; message?: string };
const initial: LoginState = { step: "email" };
const input =
  "mt-2 min-h-11 w-full rounded-card border border-input-border bg-surface px-3 text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function SignInForm({ next }: { next?: string }) {
  const [requestState, setRequestState] = useState<LoginState>(initial);
  const [requestPending, setRequestPending] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [verifyPending, setVerifyPending] = useState(false);
  const codeStep = requestState.step === "code";
  return (
    <div className="rounded-hero bg-surface mx-auto max-w-md border p-5">
      <h2 className="text-xl font-bold">Sign in</h2>
      <p className="text-muted mt-2 text-sm">
        Sign in to keep your profile and future tickets together. You retain ownership of your data.
      </p>
      <form onSubmit={async (event) => {
        event.preventDefault();
        const email = String(new FormData(event.currentTarget).get("email") ?? "").trim().toLowerCase();
        setRequestPending(true);
        try {
          const response = await fetch("/api/auth/request-code", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          });
          if (response.status === 429) {
            setRequestState((state) => ({ ...state, message: "Too many code requests. Please try again later." }));
          } else if (response.ok) {
            setRequestState({ step: "code", email, message: "If delivery is available, a code is on its way. You can resend after 30 seconds." });
          } else {
            setRequestState((state) => ({ ...state, message: "We couldn't send a code. Please try again later." }));
          }
        } catch {
          setRequestState((state) => ({ ...state, message: "We couldn't send a code. Please check your connection and try again." }));
        } finally {
          setRequestPending(false);
        }
      }} className="mt-6">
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
        <form onSubmit={async (event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code") ?? "");
          setVerifyPending(true);
          setVerifyMessage("");
          try {
            const result = await signIn("credentials", {
              email: requestState.email,
              code,
              redirect: false,
              redirectTo: next ? `/welcome?next=${encodeURIComponent(next)}` : "/welcome",
            });
            if (result?.status === 429) {
              setVerifyMessage("Too many verification attempts. Please try again later.");
            } else if (result?.error || !result?.url) {
              setVerifyMessage("The code is invalid, expired or locked. Please try again later.");
            } else {
              const destination = new URL(result.url, window.location.origin);
              if (destination.origin !== window.location.origin) throw new Error("Invalid sign-in redirect.");
              window.location.assign(destination.href);
            }
          } catch {
            setVerifyMessage("Sign-in is temporarily unavailable. Please try again.");
          } finally {
            setVerifyPending(false);
          }
        }} className="mt-6">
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
          {verifyMessage && (
            <p role="alert" className="text-error mt-3 text-sm">
              {verifyMessage}
            </p>
          )}
          <p className="text-muted mt-5 text-xs">
            Review the <Link className="text-accent underline" href="/terms">terms</Link> and <Link className="text-accent underline" href="/privacy">privacy notice</Link>.
          </p>
        </form>
      )}
    </div>
  );
}
