"use client";

import { useState } from "react";

type StaffGrant = {
  role: string;
  eventIds: string[];
  events: string[];
  collegeId?: string;
  college?: string;
};
type StaffUser = { id: string; name: string; email: string; roles: StaffGrant[] };
type Reference = {
  users: StaffUser[];
  colleges: Array<{ id: string; name: string; shortName: string }>;
  events: Array<{ id: string; title: string }>;
  pocsByCollege: Record<string, Array<{ name: string; email: string }>>;
};

const buttonClass =
  "border-hairline bg-surface hover:bg-tint inline-flex min-h-11 items-center justify-center rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-50";

export function RoleManager({ initial }: { initial: Reference }) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("event_manager");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [collegeId, setCollegeId] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  async function search(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/staff/roles?q=${encodeURIComponent(query)}`, {
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) return setMessage(result.error ?? "Could not search users.");
    setData(result);
    setMessage("");
  }

  async function mutate(payload: Record<string, unknown>, key: string) {
    setBusy(key);
    setMessage("");
    try {
      const response = await fetch("/api/staff/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update role.");
      const refreshed = await fetch(`/api/staff/roles?q=${encodeURIComponent(query)}`, {
        cache: "no-store",
      });
      if (refreshed.ok) setData(await refreshed.json());
      setMessage("Role grants updated and audited.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update role.");
    } finally {
      setBusy("");
    }
  }

  function grantPayload(userId: string) {
    return {
      operation: "grant",
      userId,
      role,
      ...(role === "event_manager" || role === "volunteer" ? { eventIds: selectedEvents } : {}),
      ...(role === "college_poc" ? { collegeId } : {}),
    };
  }

  return (
    <div className="space-y-6">
      <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="staff-user-search">Search users</label>
        <input
          id="staff-user-search"
          className="border-input-border bg-surface min-h-11 flex-1 rounded-xl border px-3 text-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or email"
        />
        <button className={buttonClass} type="submit">Search</button>
      </form>

      <section className="rounded-card bg-surface border-hairline space-y-3 border p-4">
        <h2 className="font-bold">New grant</h2>
        <label className="block text-sm font-medium">
          Role
          <select
            className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-xl border px-3"
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setSelectedEvents([]);
            }}
          >
            <option value="event_manager">Event manager</option>
            <option value="volunteer">Volunteer</option>
            <option value="college_poc">College POC</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        {(role === "event_manager" || role === "volunteer") && (
          <label className="block text-sm font-medium">
            Events {role === "volunteer" && <span className="text-muted">(leave empty for all events)</span>}
            <select
              multiple
              size={Math.min(5, Math.max(2, data.events.length))}
              className="border-input-border bg-surface mt-1 w-full rounded-xl border p-2"
              value={selectedEvents}
              onChange={(event) =>
                setSelectedEvents(Array.from(event.currentTarget.selectedOptions, (option) => option.value))
              }
            >
              {data.events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
        )}
        {role === "college_poc" && (
          <label className="block text-sm font-medium">
            College
            <select
              className="border-input-border bg-surface mt-1 min-h-11 w-full rounded-xl border px-3"
              value={collegeId}
              onChange={(event) => setCollegeId(event.target.value)}
              required
            >
              <option value="">Choose a college</option>
              {data.colleges.map((college) => (
                <option key={college.id} value={college.id}>
                  {college.name} — current POCs: {(data.pocsByCollege[college.id] ?? []).map((poc) => poc.name || poc.email).join(", ") || "none"}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="text-muted text-xs">Changes are audited. Grants take effect on the next server request.</p>
      </section>

      {message && <p role="status" className="rounded-xl bg-tint p-3 text-sm">{message}</p>}

      <section className="space-y-3">
        <h2 className="font-bold">Users ({data.users.length})</h2>
        {data.users.length === 0 && (
          <p className="text-muted rounded-card bg-surface border-hairline border p-4 text-sm">
            No matching users. Try a name or verified email.
          </p>
        )}
        {data.users.map((user) => (
          <article key={user.id} className="rounded-card bg-surface border-hairline space-y-3 border p-4">
            <div>
              <h3 className="font-semibold">{user.name || "Unnamed account"}</h3>
              <p className="text-muted text-sm">{user.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {user.roles.length === 0 && <span className="text-muted text-sm">No staff grants</span>}
              {user.roles.map((grant, index) => {
                const revokePayload = {
                  operation: "revoke",
                  userId: user.id,
                  role: grant.role,
                  ...(grant.role === "event_manager" || grant.role === "volunteer"
                    ? { eventIds: grant.eventIds }
                    : {}),
                  ...(grant.role === "college_poc" ? { collegeId: grant.collegeId } : {}),
                };
                return (
                  <span key={`${grant.role}-${grant.collegeId ?? grant.eventIds.join() ?? index}`} className="bg-tint inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-xs">
                    <span>
                      {grant.role.replaceAll("_", " ")}
                      {grant.events.length > 0 ? ` · ${grant.events.join(", ")}` : ""}
                      {grant.college ? ` · ${grant.college}` : ""}
                      {grant.role === "volunteer" && grant.eventIds.length === 0 ? " · all events" : ""}
                    </span>
                    <button
                      type="button"
                      className="text-error font-bold underline"
                      disabled={Boolean(busy)}
                      onClick={() => mutate(revokePayload, `${user.id}-${index}`)}
                    >
                      Revoke
                    </button>
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              className={buttonClass}
              disabled={Boolean(busy) || (role === "college_poc" && !collegeId) || (role === "event_manager" && !selectedEvents.length)}
              onClick={() => mutate(grantPayload(user.id), user.id)}
            >
              {busy === user.id ? "Saving…" : `Grant ${role.replaceAll("_", " ")}`}
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}
