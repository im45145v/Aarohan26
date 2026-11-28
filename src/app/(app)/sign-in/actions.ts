"use server";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { emailSchema, requestOtp } from "@/server/otp";
import { safeReturnPath } from "@/lib/return-path";

export type LoginState = { step: "email" | "code"; email?: string; message?: string };

export async function requestCode(_state: LoginState, form: FormData): Promise<LoginState> {
  const parsed = emailSchema.safeParse(form.get("email"));
  if (!parsed.success) return { step: "email", message: "Enter a valid email address." };
  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  try {
    await requestOtp(parsed.data, ip);
  } catch {
    // Do not log email addresses, codes, credentials, or provider responses.
    return {
      step: "email",
      email: parsed.data,
      message: "We couldn't send a code. Please try again later.",
    };
  }
  return {
    step: "code",
    email: parsed.data,
    message: "If delivery is available, a code is on its way. You can resend after 30 seconds.",
  };
}

export async function verifyCode(_state: LoginState, form: FormData): Promise<LoginState> {
  try {
    const next = safeReturnPath(form.get("next"));
    await signIn("credentials", {
      email: form.get("email"),
      code: form.get("code"),
      redirectTo: next ? `/welcome?next=${encodeURIComponent(next)}` : "/welcome",
    });
  } catch (error) {
    if (error instanceof AuthError)
      return {
        step: "code",
        email: String(form.get("email") || ""),
        message: "The code is invalid, expired or locked. Please try again later.",
      };
    throw error;
  }
  return { step: "code" };
}
