"use client";

import * as Ably from "ably";
import { useEffect, useMemo, useState } from "react";
import { offlineDb } from "@/lib/offline-db";
import { useOnlineStatus } from "@/lib/use-online-status";
import { Button } from "@/components/ui/button";

type Channel = {
  id: string;
  kind: "event" | "team" | "announcements" | "poc" | "dm";
  name: string;
  ablyName: string;
  readOnly: boolean;
  canModerate: boolean;
};
type Message = {
  id: string;
  authorId: string;
  author: string;
  body: string;
  createdAt: string;
  deleted?: boolean;
};

const groups: { label: string; kinds: Channel["kind"][] }[] = [
  { label: "My teams", kinds: ["team"] },
  { label: "My events", kinds: ["event"] },
  { label: "Announcements", kinds: ["announcements"] },
  { label: "POCs and organisers", kinds: ["poc"] },
];

export function ChatClient({
  userId,
  channels,
  selectedId,
}: {
  userId: string;
  channels: Channel[];
  selectedId?: string;
}) {
  const [activeId, setActiveId] = useState(
    channels.some((channel) => channel.id === selectedId) ? selectedId! : channels[0]?.id || "",
  );
  const active = channels.find((channel) => channel.id === activeId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const online = useOnlineStatus();

  const cacheKey = useMemo(() => `${userId}:${activeId}`, [userId, activeId]);
  useEffect(() => {
    let disposed = false;
    async function load() {
      if (!activeId) return;
      const cached = offlineDb ? await offlineDb.chat.get(cacheKey) : undefined;
      if (!disposed && Array.isArray(cached?.value)) setMessages(cached.value as Message[]);
      if (!navigator.onLine) return;
      try {
        const response = await fetch(`/api/chat/${activeId}/messages`, { cache: "no-store" });
        if (!response.ok) throw new Error("Chat history could not be loaded.");
        const data = (await response.json()) as { messages: Message[] };
        if (disposed) return;
        setMessages(data.messages);
        await offlineDb?.chat.put({
          key: cacheKey,
          userId,
          channelId: activeId,
          value: data.messages.slice(-50),
          updatedAt: Date.now(),
        });
        await fetch(`/api/chat/${activeId}/read`, { method: "POST" }).catch(() => undefined);
      } catch {
        if (!disposed && !cached) setError("Connect to load chat. Recent messages may be available offline.");
      }
    }
    void load();
    return () => {
      disposed = true;
    };
  }, [activeId, cacheKey, userId]);

  useEffect(() => {
    if (!active || !navigator.onLine) return;
    const client = new Ably.Realtime({ authUrl: "/api/ably/token", authMethod: "GET" });
    const channel = client.channels.get(active.ablyName);
    const onMessage = (message: Ably.Message) => {
      const incoming = message.data as Message;
      if (!incoming?.id) return;
      setMessages((current) => {
        if (current.some((item) => item.id === incoming.id)) return current;
        const next = [...current, incoming].slice(-50);
        void offlineDb?.chat.put({
          key: cacheKey,
          userId,
          channelId: active.id,
          value: next,
          updatedAt: Date.now(),
        });
        return next;
      });
    };
    const onDeleted = (message: Ably.Message) => {
      const data = message.data as { id?: string };
      if (data.id) {
        setMessages((current) => current.map((item) => item.id === data.id
          ? { ...item, body: "Message removed", deleted: true }
          : item));
      }
    };
    channel.subscribe("message", onMessage);
    channel.subscribe("deleted", onDeleted);
    return () => {
      channel.unsubscribe("message", onMessage);
      channel.unsubscribe("deleted", onDeleted);
      client.close();
    };
  }, [active, cacheKey, userId]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !body.trim() || sending || !online) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch(`/api/chat/${active.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const result = (await response.json()) as Message | { error: string };
      if (!response.ok) throw new Error("error" in result ? result.error : "Message was not sent.");
      const message = result as Message;
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message].slice(-50));
      setBody("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Message was not sent.");
    } finally {
      setSending(false);
    }
  }

  async function moderate(input: unknown) {
    const response = await fetch("/api/chat/moderation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) setError("That action is not available for your role.");
    else if ((input as { action?: string }).action === "delete") {
      const messageId = (input as { messageId: string }).messageId;
      setMessages((current) => current.map((item) => item.id === messageId
        ? { ...item, body: "Message removed", deleted: true }
        : item));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="rounded-card bg-surface border p-3" aria-label="Chat channels">
        {groups.map((group) => {
          const items = channels.filter((channel) => group.kinds.includes(channel.kind));
          if (!items.length) return null;
          return (
            <section key={group.label} className="mb-4 last:mb-0">
              <h2 className="text-muted px-2 py-1 text-xs font-bold uppercase">{group.label}</h2>
              {items.map((channel) => (
                <button
                  type="button"
                  key={channel.id}
                  className={`min-h-11 w-full rounded-pill px-3 text-left text-sm ${activeId === channel.id ? "bg-tint text-accent font-bold" : "hover:bg-panel"}`}
                  onClick={() => {
                    setActiveId(channel.id);
                    setError("");
                  }}
                >
                  {channel.name}
                </button>
              ))}
            </section>
          );
        })}
      </aside>

      <section className="rounded-card bg-surface flex min-h-[65vh] flex-col border">
        <div className="border-hairline flex items-center justify-between border-b p-4">
          <div>
            <h2 className="font-bold">{active?.name || "Chat"}</h2>
            <p className="text-muted text-xs">{online ? "Messages update live" : "Offline · showing saved messages"}</p>
          </div>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {!messages.length && (
            <p className="text-muted py-8 text-center text-sm">No messages yet. Start the conversation.</p>
          )}
          {messages.map((message) => (
            <article key={message.id} className="rounded-card bg-panel max-w-[95%] p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold">{message.author || (message.authorId === userId ? "You" : "Attendee")}</p>
                <time className="text-muted text-xs" dateTime={message.createdAt}>
                  {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(message.createdAt))}
                </time>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.body}</p>
              {!message.deleted && (
                <div className="mt-2 flex gap-3">
                  <button
                    type="button"
                    className="text-muted min-h-11 text-xs underline"
                    onClick={() => {
                      const reason = window.prompt("Why are you reporting this message?");
                      if (reason) void moderate({ action: "report", messageId: message.id, reason });
                    }}
                  >
                    Report
                  </button>
                  {active?.canModerate && message.authorId !== userId && (
                    <>
                      <button
                        type="button"
                        className="text-muted min-h-11 text-xs underline"
                        onClick={() => void moderate({ action: "delete", messageId: message.id })}
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        className="text-muted min-h-11 text-xs underline"
                        onClick={() => void moderate({ action: "mute", userId: message.authorId, channelId: active.id, minutes: 10 })}
                      >
                        Mute 10 min
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
        {error && <p className="text-error px-4 pb-2 text-sm" role="alert">{error}</p>}
        {active?.readOnly ? (
          <p className="text-muted border-hairline border-t p-4 text-sm">This channel is read-only for attendees.</p>
        ) : (
          <form onSubmit={send} className="border-hairline flex gap-2 border-t p-3">
            <label className="sr-only" htmlFor="chat-message">Message</label>
            <input
              id="chat-message"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={1000}
              disabled={!online || sending}
              className="rounded-pill bg-panel min-h-11 min-w-0 flex-1 px-4 text-sm outline-none"
              placeholder={online ? "Write a message" : "Needs a connection"}
            />
            <Button disabled={!online || sending || !body.trim()} size="sm">
              {sending ? "Sending…" : "Send"}
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
