import Link from "next/link";
import { Bell } from "lucide-react";
import { InboxList } from "@/components/chat/inbox-list";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { currentUser } from "@/server/current-user";
import { listNotifications } from "@/server/messaging";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbox" };

export default async function InboxPage() {
  const user = await currentUser();
  if (!user) return (
    <EmptyState icon={Bell} title="Sign in to view your inbox" description="Announcements and event reminders will be kept here.">
      <Button asChild size="sm"><Link href="/sign-in">Sign in</Link></Button>
    </EmptyState>
  );
  const notifications = await listNotifications(user.id);
  const initial = notifications.map((row) => ({
    _id: String(row._id),
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
    pinned: row.pinned,
  }));
  return (
    <div className="mx-auto max-w-[720px]">
      <h2 className="mb-5 text-xl font-bold">Inbox</h2>
      <InboxList initial={initial} />
    </div>
  );
}
