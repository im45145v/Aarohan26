"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { manageTeam } from "./team-actions";

type Team = {
  id: string;
  name: string;
  captain: boolean;
  editable: boolean;
  inviteCode?: string;
  collegeApproval?: { status?: string; note?: string };
  members: { id: string; name: string }[];
};
export function TeamControls({ team, userId }: { team: Team; userId: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const router = useRouter();
  function run(input: unknown) {
    start(async () => {
      const result = await manageTeam(input);
      setMessage(result.message);
      if (result.ok) router.refresh();
    });
  }
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm font-semibold">Team: {team.name}</p>
      {team.collegeApproval?.status === "rejected" && team.collegeApproval.note && (
        <p className="rounded-card border-error bg-live-bg p-3 text-sm">
          College POC feedback: {team.collegeApproval.note}
        </p>
      )}
      {team.captain && team.inviteCode && (
        <p className="text-muted text-sm">
          Invite code: {team.inviteCode} ·{" "}
          <a className="text-accent underline" href={`/join/${team.inviteCode}`}>
            Invite link
          </a>
        </p>
      )}
      {team.editable && team.captain && (
        <>
          <label className="block text-sm font-semibold">
            Invite by email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="border-input-border rounded-card mt-1 min-h-11 w-full border px-3"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={pending || !email}
              onClick={() => run({ kind: "invite", teamId: team.id, email })}
            >
              Invite
            </Button>
            <Button
              size="sm"
              disabled={pending}
              onClick={() => run({ kind: "submit", teamId: team.id })}
            >
              Submit team
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => run({ kind: "disband", teamId: team.id })}
            >
              Disband team
            </Button>
          </div>
          {team.members
            .filter((member) => member.id !== userId)
            .map((member) => (
              <div key={member.id} className="flex items-center justify-between text-sm">
                {member.name}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => run({ kind: "remove", teamId: team.id, memberId: member.id })}
                >
                  Remove
                </Button>
              </div>
            ))}
        </>
      )}
      {team.editable && !team.captain && (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => run({ kind: "leave", teamId: team.id })}
        >
          Leave team
        </Button>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
export function InvitationControls({ id, code }: { id: string; code: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const router = useRouter();
  function decline() {
    start(async () => {
      const result = await manageTeam({ kind: "decline", teamId: id });
      setMessage(result.message);
      if (result.ok) router.refresh();
    });
  }
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <Button asChild size="sm">
          <Link href={`/join/${code}`}>Review and accept</Link>
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={decline}>
          Decline
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
