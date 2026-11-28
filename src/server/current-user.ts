import { auth } from "@/auth";
import { getAuthorizationUser } from "@/lib/authz";

export async function currentUser() {
  const session = await auth();
  return session?.user?.id ? getAuthorizationUser(session.user.id) : null;
}
