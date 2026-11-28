import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { ChatClient } from "@/components/chat/chat-client";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { currentUser } from "@/server/current-user";
import { getChannelsForUser } from "@/server/messaging";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chat" };

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const user = await currentUser();
  if (!user) {
    return (
      <EmptyState icon={MessageCircle} title="Sign in to chat" description="Your event and team conversations are waiting.">
        <Button asChild size="sm"><Link href="/sign-in">Sign in</Link></Button>
      </EmptyState>
    );
  }
  const { channel } = await searchParams;
  const channels = await getChannelsForUser(user);
  return (
    <div className="mx-auto max-w-[1080px]">
      <div className="mb-5">
        <h2 className="text-xl font-bold">Chat</h2>
        <p className="text-muted mt-1 text-sm">Keep event coordination useful and respectful.</p>
      </div>
      <ChatClient userId={user.id} channels={channels} selectedId={channel} />
    </div>
  );
}
