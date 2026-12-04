"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

type NotificationRow = {
  _id: string;
  kind: string;
  title: string;
  body: string;
  link?: string;
  readAt?: string;
  createdAt: string;
  pinned?: boolean;
};

function groupLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long" }).format(date);
}

export function InboxList({ initial }: { initial: NotificationRow[] }) {
  const router = useRouter();
  const groups = new Map<string, NotificationRow[]>();
  for (const row of initial) {
    const key = groupLabel(row.createdAt);
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  async function markRead(id: string) {
    await fetch(`/api/inbox/${id}/read`, { method: "POST" });
    router.refresh();
  }
  if (!initial.length) {
    return (
      <div className="rounded-card bg-surface border p-6 text-center">
        <h2 className="font-bold">You&apos;re all caught up</h2>
        <p className="text-muted mt-1 text-sm">Announcements and reminders will appear here.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {[...groups].map(([label, rows]) => (
        <section key={label}>
          <h2 className="text-muted mb-2 text-xs font-bold uppercase">{label}</h2>
          <div className="space-y-3">
            {rows.map((row) => (
              <article key={row._id} className={`rounded-card bg-surface border p-4 ${row.readAt ? "" : "border-accent"}`}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-accent text-xs font-bold uppercase">{row.kind}</p>
                  {!row.readAt && <span className="bg-court-blue size-2 rounded-full" aria-label="Unread" />}
                  <time className="text-muted ml-auto text-xs">{new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(row.createdAt))}</time>
                </div>
                <h3 className="mt-2 font-bold">{row.title}</h3>
                <p className="text-muted mt-1 whitespace-pre-wrap text-sm">{row.body}</p>
                <div className="mt-2 flex gap-4">
                  {row.link && <Link className="text-accent min-h-11 inline-flex items-center text-sm font-bold" href={row.link}>Open →</Link>}
                  {!row.readAt && (
                    <button className="text-muted min-h-11 text-sm underline" onClick={() => void markRead(row._id)}>
                      Mark read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
