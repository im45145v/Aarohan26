import { notFound } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { getStaffTeam } from "@/server/staff";

export default async function StaffTeamDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await currentUser();
  if (!user) notFound();
  const { id } = await params;
  let team;
  try {
    team = await getStaffTeam(user, id);
  } catch {
    notFound();
  }
  if (!team) notFound();
  const teamData = team as {
    name: string;
    event: string;
    college: string;
    status: string;
    approval: { status: string; note: string };
    members: Array<{
      id: string;
      name: string;
      email: string;
      phone: string;
      registrationStatus: string;
      paymentStatus?: string;
    }>;
  };
  return (
    <section>
      <h2 className="text-xl font-bold">{teamData.name}</h2>
      <p className="text-muted mt-1 text-sm">{teamData.event} · {teamData.college} · {teamData.status}</p>
      <p className="text-muted mt-1 text-sm">Why you can see this: your grant matches this event or college. Staff can view rosters but do not edit them here.</p>
      {teamData.approval.status !== "not_required" && <p className="bg-tint mt-3 rounded-xl p-3 text-sm">College approval: {teamData.approval.status}{teamData.approval.note ? ` · ${teamData.approval.note}` : ""}</p>}
      <ul className="mt-4 space-y-2">
        {teamData.members.map((member) => (
          <li key={member.id} className="rounded-card bg-surface border-hairline border p-3">
            <strong>{member.name}</strong>
            <p className="text-muted text-sm">{member.email}{member.phone ? ` · ${member.phone}` : ""}</p>
            <p className="mt-1 text-xs">{member.registrationStatus.replaceAll("_", " ")}{member.paymentStatus ? ` · ${member.paymentStatus}` : ""}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
