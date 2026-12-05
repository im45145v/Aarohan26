import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { can, type AuthzUser } from "@/lib/authz";
import { getNow } from "@/lib/clock";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import {
  canTransition,
  checkEligibility,
  decisionSchema,
  idSchema,
  inviteSchema,
  INVITE_ALPHABET,
  teamNameSchema,
  type EligibilityEvent,
  type EligibilityUser,
  type RegistrationStatus,
} from "@/lib/registration-rules";
import { AuditLog } from "@/models/AuditLog";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";

const code = (length: number) =>
  Array.from({ length }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join("");
type Person = EligibilityUser & { _id: mongoose.Types.ObjectId; email: string; gender?: string };
type EventRow = EligibilityEvent & {
  _id: mongoose.Types.ObjectId;
  participation: "solo" | "team";
  teamMin?: number;
  teamMax?: number;
  minWomen?: number;
  feePaise: number;
  feeUnit: "per_person" | "per_team";
  collegeApproval: boolean;
};
type Member = {
  userId?: mongoose.Types.ObjectId;
  email?: string;
  status: "joined" | "invited" | "removed" | "declined";
};
type TeamRow = {
  _id: mongoose.Types.ObjectId;
  eventId: mongoose.Types.ObjectId;
  collegeId: mongoose.Types.ObjectId;
  captainId: mongoose.Types.ObjectId;
  members: Member[];
  lockedAt?: Date;
  status: string;
};
type RegistrationRow = {
  _id: mongoose.Types.ObjectId;
  eventId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  collegeId: mongoose.Types.ObjectId;
  teamId?: mongoose.Types.ObjectId;
  status: RegistrationStatus;
};

export class RegistrationError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
    public readonly missing: string[] = [],
  ) {
    super(message);
  }
}

async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  await connectDb();
  await Promise.all([Registration.init(), Team.init()]);
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    if (result === undefined) throw new Error("Transaction did not complete.");
    return result;
  } finally {
    await session.endSession();
  }
}

async function person(id: string, session: ClientSession): Promise<Person> {
  const user = await User.findOne({ _id: id, deletedAt: { $exists: false } })
    .select("+idDocKey")
    .session(session)
    .lean<Person>();
  if (!user) throw new RegistrationError("Please sign in again.", 401);
  return user;
}
async function eventById(id: string, session: ClientSession): Promise<EventRow> {
  const event = await Event.findOne({
    _id: id,
    ...demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO),
  }).session(session).lean<EventRow>();
  if (!event) throw new RegistrationError("Event not found.", 404);
  return event;
}
async function ensureParticipatingCollege(user: Person, session: ClientSession) {
  if (
    !user.collegeId ||
    !(await College.exists({ _id: user.collegeId, registrationEnabled: true }).session(session))
  )
    throw new RegistrationError("Choose one of the participating colleges.", 400, ["college"]);
}
async function teamById(id: string, session: ClientSession): Promise<TeamRow> {
  const team = await Team.findById(id).session(session).lean<TeamRow>();
  if (!team) throw new RegistrationError("Team not found.", 404);
  return team;
}
function eligible(user: Person, event: EventRow, duplicate = false) {
  const result = checkEligibility(user, event, getNow(), duplicate);
  if (!result.ok) throw new RegistrationError(result.reason, 400, result.missing);
  if (
    event.participation === "team" &&
    (event.teamMin === undefined || event.teamMax === undefined)
  )
    throw new RegistrationError("Team size is yet to be announced.");
}
function assertEditable(team: TeamRow) {
  if (team.status !== "draft" || team.lockedAt) throw new RegistrationError("This team is locked.");
}
function assertCaptain(team: TeamRow, actor: AuthzUser) {
  if (String(team.captainId) !== actor.id)
    throw new RegistrationError("Only the captain can do this.", 403);
}
async function reserve(event: EventRow, session: ClientSession) {
  const updated = await Event.updateOne(
    {
      _id: event._id,
      $expr: {
        $lt: [
          { $add: [{ $ifNull: ["$confirmedCount", 0] }, { $ifNull: ["$heldCount", 0] }] },
          "$capacity",
        ],
      },
    },
    { $inc: { confirmedCount: 1 } },
    { session },
  );
  if (!updated.modifiedCount) throw new RegistrationError("This event is full.");
}
function artefacts() {
  const short = code(6);
  return {
    qrToken: randomBytes(16).toString("base64url"),
    shortCode: `${short.slice(0, 3)}-${short.slice(3)}`,
  };
}
async function advance(
  registration: RegistrationRow,
  status: RegistrationStatus,
  session: ClientSession,
) {
  if (!canTransition(registration.status, status))
    throw new RegistrationError("This registration cannot change state.");
  const result = await Registration.updateOne(
    { _id: registration._id, status: registration.status },
    {
      $set: { status, ...(status === "confirmed" ? artefacts() : {}) },
    },
    { session },
  );
  if (!result.modifiedCount && registration.status !== status)
    throw new RegistrationError("Registration changed. Please try again.", 409);
}
function destination(event: EventRow): RegistrationStatus {
  return event.collegeApproval
    ? "pending_college_approval"
    : event.feePaise
      ? "pending_payment"
      : "confirmed";
}

export async function registerSolo(actor: AuthzUser, input: unknown) {
  const id = idSchema.parse(input);
  return transaction(async (session) => {
    const user = await person(actor.id, session);
    await ensureParticipatingCollege(user, session);
    const event = await eventById(id, session);
    if (event.participation !== "solo") throw new RegistrationError("This is a team event.");
    const existing = await Registration.findOne({ userId: user._id, eventId: event._id })
      .session(session)
      .lean<RegistrationRow>();
    const pending = existing && ["pending_college_approval", "pending_payment"].includes(existing.status);
    eligible(user, event, Boolean(existing && !pending));
    if (pending) return { id: String(existing._id), status: existing.status };
    const status = destination(event);
    if (status === "confirmed") await reserve(event, session);
    const [registration] = await Registration.create(
      [
        {
          userId: user._id,
          eventId: event._id,
          collegeId: user.collegeId,
          status,
          ...(status === "confirmed" ? artefacts() : {}),
        },
      ],
      { session },
    );
    return { id: String(registration._id), status };
  });
}

export async function createTeam(actor: AuthzUser, eventInput: unknown, nameInput: unknown) {
  const id = idSchema.parse(eventInput);
  const name = teamNameSchema.parse(nameInput);
  return transaction(async (session) => {
    const user = await person(actor.id, session);
    await ensureParticipatingCollege(user, session);
    const event = await eventById(id, session);
    if (event.participation !== "team") throw new RegistrationError("This is an individual event.");
    eligible(
      user,
      event,
      Boolean(await Registration.exists({ userId: user._id, eventId: event._id }).session(session)),
    );
    const [team] = await Team.create(
      [
        {
          eventId: event._id,
          collegeId: user.collegeId,
          name,
          captainId: user._id,
          inviteCode: code(8),
          members: [{ userId: user._id, status: "joined" }],
        },
      ],
      { session },
    );
    await Registration.create(
      [
        {
          userId: user._id,
          eventId: event._id,
          collegeId: user.collegeId,
          teamId: team._id,
          status: "draft",
        },
      ],
      { session },
    );
    return { id: String(team._id), inviteCode: String(team.inviteCode) };
  });
}

export async function joinTeam(actor: AuthzUser, input: unknown, eventInput?: unknown) {
  const inviteCode = inviteSchema.parse(input);
  const expectedEvent = eventInput === undefined ? undefined : idSchema.parse(eventInput);
  return transaction(async (session) => {
    const user = await person(actor.id, session);
    await ensureParticipatingCollege(user, session);
    const team = await Team.findOne({ inviteCode }).session(session).lean<TeamRow>();
    if (!team) throw new RegistrationError("Invite code not found.", 404);
    if (expectedEvent && String(team.eventId) !== expectedEvent)
      throw new RegistrationError("That code is for a different event.");
    assertEditable(team);
    const event = await eventById(String(team.eventId), session);
    eligible(
      user,
      event,
      Boolean(await Registration.exists({ userId: user._id, eventId: event._id }).session(session)),
    );
    if (String(user.collegeId) !== String(team.collegeId))
      throw new RegistrationError("Everyone on a team must be from the same college.");
    if (team.members.filter((member) => member.status === "joined").length >= (event.teamMax ?? 0))
      throw new RegistrationError("This team is full.");
    const members = team.members.filter(
      (member) => !(member.email === user.email && member.status === "invited"),
    );
    members.push({ userId: user._id, status: "joined" });
    await Team.updateOne(
      { _id: team._id, status: "draft", lockedAt: { $exists: false } },
      { $set: { members } },
      { session },
    );
    await Registration.create(
      [
        {
          userId: user._id,
          eventId: event._id,
          collegeId: user.collegeId,
          teamId: team._id,
          status: "draft",
        },
      ],
      { session },
    );
    return { id: String(team._id) };
  });
}

export async function inviteMember(actor: AuthzUser, teamInput: unknown, emailInput: unknown) {
  const id = idSchema.parse(teamInput);
  const email = z.string().trim().toLowerCase().email().max(254).parse(emailInput);
  return transaction(async (session) => {
    const team = await teamById(id, session);
    assertCaptain(team, actor);
    assertEditable(team);
    if (team.members.some((member) => member.email === email && member.status === "invited"))
      throw new RegistrationError("This person is already invited.");
    const invited = await User.findOne({ email, deletedAt: { $exists: false } })
      .session(session)
      .lean<Person>();
    if (
      invited &&
      team.members.some(
        (member) => String(member.userId) === String(invited._id) && member.status === "joined",
      )
    )
      throw new RegistrationError("This person is already on the team.");
    await Team.updateOne(
      { _id: team._id },
      {
        $push: {
          members: { email, ...(invited ? { userId: invited._id } : {}), status: "invited" },
        },
      },
      { session },
    );
    return { ok: true };
  });
}

export async function submitTeam(actor: AuthzUser, input: unknown) {
  const id = idSchema.parse(input);
  return transaction(async (session) => {
    const team = await teamById(id, session);
    assertCaptain(team, actor);
    assertEditable(team);
    const event = await eventById(String(team.eventId), session);
    const members = team.members.filter((member) => member.status === "joined" && member.userId);
    if (members.length < (event.teamMin ?? 2) || members.length > (event.teamMax ?? 0))
      throw new RegistrationError("The team does not meet the required size.");
    let women = 0;
    for (const member of members) {
      const user = await person(String(member.userId), session);
      await ensureParticipatingCollege(user, session);
      eligible(user, event);
      if (String(user.collegeId) !== String(team.collegeId))
        throw new RegistrationError("Everyone on a team must be from the same college.");
      if (user.gender === "female") women++;
    }
    if (event.minWomen && women < event.minWomen)
      throw new RegistrationError(`This team needs at least ${event.minWomen} women.`);
    const registrations = await Registration.find({
      teamId: team._id,
      status: { $in: ["draft", "pending_college_approval"] },
    })
      .session(session)
      .lean<RegistrationRow[]>();
    if (registrations.length !== members.length)
      throw new RegistrationError("The team roster has changed.", 409);
    const status = destination(event);
    if (status === "confirmed") await reserve(event, session);
    for (const registration of registrations) await advance(registration, status, session);
    await Team.updateOne(
      { _id: team._id },
      {
        $set: {
          lockedAt: getNow(),
          status: "submitted",
          sharePaise:
            event.feeUnit === "per_person"
              ? event.feePaise
              : Math.ceil(event.feePaise / members.length),
          collegeApproval: { status: event.collegeApproval ? "pending" : "not_required" },
        },
      },
      { session },
    );
    return { status };
  });
}

export async function leaveTeam(actor: AuthzUser, teamInput: unknown, memberInput?: unknown) {
  const id = idSchema.parse(teamInput);
  const memberId = memberInput === undefined ? actor.id : idSchema.parse(memberInput);
  return transaction(async (session) => {
    const team = await teamById(id, session);
    assertEditable(team);
    if (memberId !== actor.id) assertCaptain(team, actor);
    if (memberId === String(team.captainId))
      throw new RegistrationError("The captain must disband the team instead.");
    const index = team.members.findIndex(
      (member) => String(member.userId) === memberId && member.status === "joined",
    );
    if (index < 0) throw new RegistrationError("Team member not found.", 404);
    const registration = await Registration.findOne({ teamId: team._id, userId: memberId })
      .session(session)
      .lean<RegistrationRow>();
    if (!registration) throw new RegistrationError("Registration not found.", 409);
    await advance(registration, "cancelled", session);
    team.members[index].status = "removed";
    await Team.updateOne({ _id: team._id }, { $set: { members: team.members } }, { session });
    return { ok: true };
  });
}

export async function disbandTeam(actor: AuthzUser, input: unknown) {
  const id = idSchema.parse(input);
  return transaction(async (session) => {
    const team = await teamById(id, session);
    assertCaptain(team, actor);
    assertEditable(team);
    const registrations = await Registration.find({
      teamId: team._id,
      status: { $ne: "cancelled" },
    })
      .session(session)
      .lean<RegistrationRow[]>();
    for (const registration of registrations) await advance(registration, "cancelled", session);
    await Team.updateOne({ _id: team._id }, { $set: { status: "cancelled" } }, { session });
    return { ok: true };
  });
}

export async function declineInvitation(actor: AuthzUser, input: unknown) {
  const id = idSchema.parse(input);
  return transaction(async (session) => {
    const user = await person(actor.id, session);
    const team = await teamById(id, session);
    assertEditable(team);
    const invitation = team.members.find(
      (member) => member.email === user.email && member.status === "invited",
    );
    if (!invitation) throw new RegistrationError("Invitation not found.", 404);
    invitation.status = "declined";
    await Team.updateOne({ _id: team._id }, { $set: { members: team.members } }, { session });
    return { ok: true };
  });
}

export async function decideCollegeApproval(
  actor: AuthzUser,
  kind: "registration" | "team",
  input: unknown,
  decisionInput: unknown,
) {
  const id = idSchema.parse(input);
  const decision = decisionSchema.parse(decisionInput);
  return transaction(async (session) => {
    const team = kind === "team" ? await teamById(id, session) : null;
    const registration =
      kind === "registration"
        ? await Registration.findById(id).session(session).lean<RegistrationRow>()
        : null;
    if (!team && !registration) throw new RegistrationError("Registration not found.", 404);
    const target = team ?? registration!;
    const event = await eventById(String(target.eventId), session);
    if (
      !can(actor, kind === "team" ? "team:approve-college" : "registration:approve-college", {
        collegeId: String(target.collegeId),
        collegeApproval: event.collegeApproval,
      })
    )
      throw new RegistrationError("You cannot approve this registration.", 403);
    if (registration?.teamId) throw new RegistrationError("Approve the team as a whole.");
    if (team && (team.status !== "submitted" || !team.lockedAt))
      throw new RegistrationError("This team is not awaiting approval.", 409);
    const registrations = team
      ? await Registration.find({ teamId: team._id, status: "pending_college_approval" })
          .session(session)
          .lean<RegistrationRow[]>()
      : [registration!];
    if (
      !registrations.length ||
      registrations.some((row) => row.status !== "pending_college_approval")
    )
      throw new RegistrationError("This registration is not awaiting approval.", 409);
    if (
      team &&
      registrations.length !== team.members.filter((member) => member.status === "joined").length
    )
      throw new RegistrationError("The team roster has changed.", 409);
    if (decision.decision === "approve") {
      const status = event.feePaise ? "pending_payment" : "confirmed";
      if (status === "confirmed") await reserve(event, session);
      for (const row of registrations) await advance(row, status, session);
    } else if (!team) {
      await advance(registrations[0], "cancelled", session);
    }
    if (team) {
      const updates = {
        collegeApproval: {
          status: decision.decision === "approve" ? "approved" : "rejected",
          byUserId: actor.id,
          at: getNow(),
          note: decision.note,
        },
        ...(decision.decision === "reject" ? { status: "draft" } : {}),
      };
      await Team.updateOne(
        { _id: team._id },
        {
          $set: updates,
          ...(decision.decision === "reject" ? { $unset: { lockedAt: 1 } } : {}),
        },
        { session },
      );
    }
    await AuditLog.create(
      [
        {
          actorId: actor.id,
          action: `${kind}:college-${decision.decision}`,
          entityType: kind === "team" ? "Team" : "Registration",
          entityId: target._id,
          after: { decision: decision.decision, note: decision.note },
        },
      ],
      { session },
    );
    return { ok: true };
  });
}
