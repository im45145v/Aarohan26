"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Option = { id: string; label: string };

export function AnnouncementComposer({
  events,
  colleges,
  isAdmin,
}: {
  events: Option[];
  colleges: Option[];
  isAdmin: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>, test: boolean) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("");
    const form = new FormData(event.currentTarget);
    const kind = String(form.get("audience"));
    let audience: Record<string, unknown> = { kind };
    if (kind === "event") audience = { kind, eventIds: form.getAll("eventIds").map(String) };
    if (kind === "college") audience = { kind, collegeIds: form.getAll("collegeIds").map(String) };
    if (kind === "role") audience = { kind, roles: form.getAll("roles").map(String) };
    const publishAt = form.get("publishAt");
    const payload = {
      title: form.get("title"),
      body: form.get("body"),
      link: form.get("link") || undefined,
      audience,
      publishAt: publishAt ? new Date(String(publishAt)).toISOString() : undefined,
      push: form.get("push") === "on",
      pinned: form.get("pinned") === "on",
    };
    try {
      const response = await fetch(test ? "/api/staff/announcements/test" : "/api/staff/announcements", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string; status?: string };
      if (!response.ok) throw new Error(result.error || "Could not save this announcement.");
      setStatus(test ? "Test sent to your inbox." : result.status === "scheduled" ? "Announcement scheduled." : "Announcement published.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save this announcement.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="rounded-card bg-surface space-y-4 border p-4" onSubmit={(event) => void submit(event, false)}>
      <label className="block text-sm font-semibold">Title
        <input name="title" required maxLength={120} className="rounded-card bg-panel mt-1 min-h-11 w-full px-3" />
      </label>
      <label className="block text-sm font-semibold">Message
        <textarea name="body" required maxLength={2000} rows={5} className="rounded-card bg-panel mt-1 w-full p-3" />
      </label>
      <label className="block text-sm font-semibold">Optional link
        <input name="link" maxLength={300} placeholder="/events" className="rounded-card bg-panel mt-1 min-h-11 w-full px-3" />
      </label>
      <label className="block text-sm font-semibold">Audience
        <select name="audience" className="rounded-card bg-panel mt-1 min-h-11 w-full px-3">
          {isAdmin && <option value="all">Everyone</option>}
          <option value="event">Event registrants</option>
          {isAdmin && <option value="college">Colleges</option>}
          {isAdmin && <option value="role">Staff roles</option>}
          {isAdmin && <option value="poc">POCs and organisers</option>}
        </select>
      </label>
      <fieldset>
        <legend className="text-sm font-semibold">Event audience (for event targeting)</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {events.map((event) => <label key={event.id} className="text-sm"><input type="checkbox" name="eventIds" value={event.id} className="mr-2" />{event.label}</label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-semibold">College audience</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {colleges.map((college) => <label key={college.id} className="text-sm"><input type="checkbox" name="collegeIds" value={college.id} className="mr-2" />{college.label}</label>)}
        </div>
      </fieldset>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-sm font-semibold">Role audience</legend>
        {["volunteer", "event_manager", "college_poc"].map((role) => <label key={role} className="text-sm"><input type="checkbox" name="roles" value={role} className="mr-1" />{role.replace("_", " ")}</label>)}
      </fieldset>
      <label className="block text-sm font-semibold">Publish time (leave blank to publish now)
        <input type="datetime-local" name="publishAt" className="rounded-card bg-panel mt-1 min-h-11 w-full px-3" />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm"><input type="checkbox" name="push" className="mr-2" />Also send push</label>
        <label className="text-sm"><input type="checkbox" name="pinned" className="mr-2" />Pin on Home</label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy}>Publish / schedule</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={(event) => {
          const form = event.currentTarget.form;
          if (form) void submit({ preventDefault: () => undefined, currentTarget: form } as React.FormEvent<HTMLFormElement>, true);
        }}>Test send to me</Button>
      </div>
      {status && <p className="text-muted text-sm" role="status">{status}</p>}
    </form>
  );
}
