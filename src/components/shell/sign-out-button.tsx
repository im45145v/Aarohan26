"use client";

import { logout } from "@/app/(app)/me/actions";
import { clearPrivateOfflineData } from "@/lib/offline-db";
import { Button } from "@/components/ui/button";

export function SignOutButton({ userId }: { userId: string }) {
  async function signOut() {
    await clearPrivateOfflineData(userId);
    await logout();
  }

  return (
    <form action={signOut} className="mt-6">
      <Button variant="secondary" size="sm">Sign out</Button>
    </form>
  );
}
