import { SignInForm } from "./sign-in-form";
import { safeReturnPath } from "@/lib/return-path";
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return <SignInForm next={safeReturnPath((await searchParams).next)} />;
}
