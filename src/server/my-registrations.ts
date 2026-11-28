import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";

type Row = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  eventId: Types.ObjectId;
  teamId?: Types.ObjectId;
  status: string;
  paidAt?: Date;
};
type TeamRow = {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  name: string;
  inviteCode: string;
  captainId: Types.ObjectId;
  lockedAt?: Date;
  status: string;
  members: { userId?: Types.ObjectId; email?: string; status: string }[];
  paymentMode?: "captain" | "split";
  collegeApproval?: { status?: string; note?: string };
};
type EventRow = {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  slots: { start: Date; end: Date; venueId: Types.ObjectId }[];
  teamPayment?: "captain" | "split";
};

export async function getMyRegistrations(userId: string) {
  await connectDb();
  const user = await User.findById(userId).select("email").lean<{ email: string }>();
  if (!user) return { registrations: [], invitations: [] };
  const [registrations, teams] = await Promise.all([
    Registration.find({ userId }).sort({ createdAt: -1 }).lean<Row[]>(),
    Team.find({
      $or: [
        { "members.userId": userId },
        { members: { $elemMatch: { email: user.email, status: "invited" } } },
      ],
    }).lean<TeamRow[]>(),
  ]);
  const eventIds = [
    ...registrations.map((row) => row.eventId),
    ...teams.map((team) => team.eventId),
  ];
  const events = await Event.find({ _id: { $in: eventIds } })
    .select("title slug slots teamPayment")
    .lean<EventRow[]>();
  const memberIds = teams.flatMap((team) =>
    team.members.flatMap((member) => (member.userId ? [member.userId] : [])),
  );
  const members = await User.find({ _id: { $in: memberIds } })
    .select("name")
    .lean<{ _id: Types.ObjectId; name?: string }[]>();
  const memberNames = new Map(
    members.map((member) => [String(member._id), member.name || "Member"]),
  );
  const eventsById = new Map(events.map((event) => [String(event._id), event]));
  const teamsById = new Map(teams.map((team) => [String(team._id), team]));
  return {
    registrations: registrations.map((row) => {
      const event = eventsById.get(String(row.eventId));
      const team = row.teamId ? teamsById.get(String(row.teamId)) : undefined;
      return {
        id: String(row._id),
        status: row.status,
        paidAt: row.paidAt?.toISOString(),
        title: event?.title ?? "Event unavailable",
        slug: event?.slug,
        slots: (event?.slots || []).map((slot) => ({
          start: slot.start.toISOString(),
          end: slot.end.toISOString(),
        })),
        team: team
          ? {
              id: String(team._id),
              name: team.name,
              captain: String(team.captainId) === userId,
              paymentMode: event?.teamPayment ?? "captain",
              inviteCode: String(team.captainId) === userId ? team.inviteCode : undefined,
              editable: team.status === "draft" && !team.lockedAt,
              collegeApproval: team.collegeApproval
                ? {
                    status: team.collegeApproval.status,
                    note: team.collegeApproval.note,
                  }
                : undefined,
              members: team.members
                .filter((member) => member.status === "joined" && member.userId)
                .map((member) => ({
                  id: String(member.userId),
                  name: memberNames.get(String(member.userId)) || "Member",
                })),
            }
          : undefined,
      };
    }),
    invitations: teams
      .filter(
        (team) =>
          team.status === "draft" &&
          !team.lockedAt &&
          team.members.some((member) => member.status === "invited" && member.email === user.email),
      )
      .map((team) => ({
        id: String(team._id),
        name: team.name,
        event: eventsById.get(String(team.eventId))?.title ?? "Event unavailable",
        code: team.inviteCode,
      })),
  };
}

export async function getInvitationPreview(code: string) {
  await connectDb();
  const team = await Team.findOne({
    inviteCode: code,
    status: "draft",
    lockedAt: { $exists: false },
  })
    .select("name eventId collegeId")
    .lean<{ name: string; eventId: Types.ObjectId; collegeId: Types.ObjectId }>();
  if (!team) return null;
  const event = await Event.findById(team.eventId).select("title").lean<EventRow>();
  return event ? { name: team.name, title: event.title, eventId: String(event._id) } : null;
}
