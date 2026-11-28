"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { saveProfile } from "@/app/(app)/me/actions";

export function WelcomeProfile({
  colleges,
  next,
}: {
  colleges: { id: string; name: string }[];
  next?: string;
}) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <form action={action} className="rounded-hero bg-surface mx-auto max-w-md space-y-4 border p-5">
      <input type="hidden" name="_onboarding" value="1" />
      {next && <input type="hidden" name="next" value={next} />}
      <h2 className="text-xl font-bold">Welcome to Aarohan26</h2>
      <p className="text-muted text-sm">Just your name and college to get started.</p>
      <label className="block font-semibold">
        Name
        <input
          name="name"
          required
          autoComplete="name"
          className="border-input-border rounded-card mt-2 min-h-11 w-full border px-3"
        />
        <span className="text-muted mt-1 block text-xs">Used to identify you at your matches.</span>
      </label>
      <label className="block font-semibold">
        College
        <select
          name="collegeId"
          defaultValue=""
          required
          className="border-input-border rounded-card mt-2 min-h-11 w-full border px-3"
        >
          <option value="">Choose college</option>
          {colleges.map((college) => (
            <option key={college.id} value={college.id}>
              {college.name}
            </option>
          ))}
        </select>
        <span className="text-muted mt-1 block text-xs">Used to place you with your college.</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="terms" required className="mt-1 size-5" />
        <span>
          I agree to the{" "}
          <Link className="text-accent underline" href="/terms">
            terms
          </Link>{" "}
          and{" "}
          <Link className="text-accent underline" href="/privacy">
            privacy notice
          </Link>
          .
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="marketing" className="mt-1 size-5" />
        <span>Send me optional updates.</span>
      </label>
      <Button disabled={pending}>Continue</Button>
      {state.message && !state.ok && (
        <p role="alert" className="text-error text-sm">
          {state.message}
        </p>
      )}
    </form>
  );
}
