import "server-only";
// Mongoose lean projections are not typed in this project; returned objects are explicitly mapped to scoped DTOs.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomBytes, randomInt } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import {
  can,
  getEventManagerEventIds,
  getPocCollegeIds,
  hasRole,
  isAdmin,
  type AuthzUser,
} from "@/lib/authz";
import { toCsv } from "@/lib/csv";
import { connectDb } from "@/lib/db";
import {
  canRemoveAdmin,
  compRegistrationInput,
  eventContentInput,
  isSameGrant,
  normaliseRoleScope,
  roleGrantInput,
  resolveRegistrationScope,
} from "@/lib/staff-policy";
import { AuditLog } from "@/models/AuditLog";
import { College } from "@/models/College";
import { Counter } from "@/models/Counter";
import { Event } from "@/models/Event";
import { FestSettings } from "@/models/FestSettings";
import { Fixture } from "@/models/Fixture";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Refund } from "@/models/Refund";
import { Registration } from "@/models/Registration";
import { Sport } from "@/models/Sport";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { Venue } from "@/models/Venue";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const listInput = z.object({
  eventId: objectId.optional(),
  collegeId: objectId.optional(),
  scope: z.enum(["event", "college"]).optional(),
  status: z.enum([
    "draft",
    "pending_college_approval",
    "pending_payment",
    "confirmed",
    "cancelled",
    "refunded",
  ]).optional(),
  payment: z.enum(["paid", "pending", "free", "refunded"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
const searchInput = z.object({ q: z.string().trim().max(100).optional() });
const eventListInput = z.object({
  eventId: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});
const teamListInput = eventListInput.extend({
  collegeId: objectId.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export class StaffError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export async function listCompTeams(actor: AuthzUser, eventInput: unknown) {
  requireAction(actor, "registration:comp");
  const eventId = objectId.parse(eventInput);
  const event = await Event.findById(eventId).select("participation teamMax").lean<any>();
  if (!event) throw new StaffError("Event not found.", 404);
  if (event.participation !== "team") return [];
  const teams = await Team.find({ eventId, status: "confirmed" })
    .select("name members")
    .sort({ name: 1 })
    .limit(200)
    .lean<any[]>();
  return teams
    .filter((team) => team.members.length < event.teamMax)
    .map((team) => ({
      id: String(team._id),
      name: team.name,
      members: team.members.length,
      maxMembers: event.teamMax,
    }));
}

function requireAction(
  actor: AuthzUser,
  action: Parameters<typeof can>[1],
  resource: Parameters<typeof can>[2] = {},
) {
  if (!can(actor, action, resource)) throw new StaffError("You cannot access this staff data.", 403);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serialiseAuditValue(value: unknown) {
  if (value === undefined || value === null) return value;
  return JSON.parse(
    JSON.stringify(value, (_key, item) =>
      item && typeof item.toHexString === "function" ? item.toHexString() : item,
    ),
  ) as unknown;
}

function scopedEventIds(actor: AuthzUser): string[] {
  return getEventManagerEventIds(actor);
}

function parseListInput(input: unknown) {
  const parsed = listInput.parse(input);
  if (parsed.q) parsed.q = parsed.q.trim();
  return parsed;
}

function assertScopeInput(actor: AuthzUser, input: { collegeId?: string; eventId?: string }) {
  if (!isAdmin(actor) && hasRole(actor, "college_poc") && input.collegeId)
    throw new StaffError("College POC requests cannot choose a college.", 403);
  const pocCollegeIds = getPocCollegeIds(actor);
  if (
    input.eventId &&
    !can(actor, "registration:list", { eventId: input.eventId }) &&
    !pocCollegeIds.some((collegeId) =>
      can(actor, "registration:list", { collegeId }),
    )
  )
    throw new StaffError("You cannot access that event.", 403);
  if (input.collegeId && !can(actor, "registration:list", { collegeId: input.collegeId }))
    throw new StaffError("You cannot access that college.", 403);
}

function authorizeRegistrationList(actor: AuthzUser, input: ReturnType<typeof parseListInput>) {
  const resolved = resolveRegistrationScope(actor, input);
  if (!resolved.ok) throw new StaffError(resolved.message, 403);
}

function registrationQuery(
  actor: AuthzUser,
  input: ReturnType<typeof parseListInput>,
): Record<string, unknown> {
  const resolved = resolveRegistrationScope(actor, input);
  if (!resolved.ok) throw new StaffError(resolved.message, 403);
  return resolved.query;
}

function paymentLabel(
  registration: { status: string; orderId?: unknown },
  orderStatus?: string,
  freeEvent = false,
): "paid" | "pending" | "free" | "refunded" {
  if (registration.status === "refunded" || orderStatus === "refunded") return "refunded";
  if (orderStatus === "paid" || orderStatus === "partially_refunded") return "paid";
  if (registration.status === "pending_payment" || orderStatus === "awaiting_payment") return "pending";
  if (
    !registration.orderId &&
    (registration.status === "confirmed" ||
      (registration.status === "pending_college_approval" && freeEvent))
  )
    return "free";
  return "pending";
}

async function applyPaymentFilter(
  query: Record<string, unknown>,
  payment: "paid" | "pending" | "free" | "refunded",
) {
  const candidates = await Registration.find(query).select("orderId status").lean();
  const orderIds = candidates.map((row: any) => row.orderId).filter(Boolean);
  const orders = await Order.find({ _id: { $in: orderIds } }).select("status").lean();
  const statuses = new Map(orders.map((order: any) => [String(order._id), order.status]));
  const matchingIds = candidates
    .filter((row: any) => paymentLabel(row, statuses.get(String(row.orderId))) === payment)
    .map((row: any) => row._id);
  query._id = { $in: matchingIds };
}

async function hydrateRegistrations(rows: Array<Record<string, any>>, includePayment: boolean) {
  const ids = (key: string) => rows.map((row) => row[key]).filter(Boolean);
  const [users, events, colleges, teams] = await Promise.all([
    User.find({ _id: { $in: ids("userId") } })
      .select("name email collegeId phone gender programme batch rollNumber tshirtSize")
      .lean(),
    Event.find({ _id: { $in: ids("eventId") } })
      .select("title slug collegeApproval slots feePaise")
      .lean(),
    College.find({ _id: { $in: ids("collegeId") } }).select("name shortName").lean(),
    Team.find({ _id: { $in: ids("teamId") } }).select("name captainId members eventId collegeId").lean(),
  ]);
  const userMap = new Map(users.map((row: any) => [String(row._id), row]));
  const eventMap = new Map(events.map((row: any) => [String(row._id), row]));
  const collegeMap = new Map(colleges.map((row: any) => [String(row._id), row]));
  const teamMap = new Map(teams.map((row: any) => [String(row._id), row]));
  const teamIds = teams.map((row: any) => row._id);
  const teamCheckins = teamIds.length
    ? await Registration.aggregate([
        { $match: { teamId: { $in: teamIds }, status: "confirmed" } },
        { $group: {
          _id: "$teamId",
          total: { $sum: 1 },
          checkedIn: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$checkedInAt", null] }, null] }, 1, 0] } },
        } },
      ])
    : [];
  const teamProgress = new Map(teamCheckins.map((row: any) => [String(row._id), { checkedIn: row.checkedIn, total: row.total }]));
  let orderMap = new Map<string, string>();
  if (includePayment) {
    const orders = await Order.find({ _id: { $in: ids("orderId") } }).select("status").lean();
    orderMap = new Map(orders.map((order: any) => [String(order._id), order.status]));
  }
  return rows.map((row) => {
    const user = userMap.get(String(row.userId));
    const event = eventMap.get(String(row.eventId));
    const college = collegeMap.get(String(row.collegeId));
    const team = teamMap.get(String(row.teamId));
    const raw = row as any;
    return {
      id: String(row._id),
      status: raw.status,
      source: raw.source,
      checkedInAt: raw.checkedInAt ?? null,
      paidAt: raw.paidAt ?? null,
      createdAt: raw.createdAt,
      user: user
        ? {
            id: String((user as any)._id),
            name: (user as any).name ?? "",
            email: (user as any).email,
            phone: (user as any).phone ?? "",
            gender: (user as any).gender ?? "",
            programme: (user as any).programme ?? "",
            batch: (user as any).batch ?? "",
            rollNumber: (user as any).rollNumber ?? "",
            tshirtSize: (user as any).tshirtSize ?? "",
          }
        : null,
      college: college ? { id: String((college as any)._id), name: (college as any).name } : null,
      event: event
        ? {
            id: String((event as any)._id),
            title: (event as any).title,
            slug: (event as any).slug,
            collegeApproval: (event as any).collegeApproval,
          }
        : null,
      team: team
        ? {
            id: String((team as any)._id),
            name: (team as any).name,
            captainId: String((team as any).captainId),
            ...teamProgress.get(String((team as any)._id)),
          }
        : null,
      paymentStatus: includePayment
        ? paymentLabel(raw, orderMap.get(String(raw.orderId)), (event as any)?.feePaise === 0)
        : undefined,
    };
  });
}

export async function listStaffRegistrations(actor: AuthzUser, rawInput: unknown) {
  const input = parseListInput(rawInput);
  authorizeRegistrationList(actor, input);
  const query = registrationQuery(actor, input);
  if (input.payment && !isAdmin(actor) && !hasRole(actor, "college_poc"))
    throw new StaffError("Payment status filters are not available to event managers.", 403);
  if (input.status) query.status = input.status;
  if (input.q) {
    const regex = new RegExp(escapeRegex(input.q), "i");
    const matches = await User.find({ $or: [{ name: regex }, { email: regex }] }).select("_id").lean();
    query.userId = { $in: matches.map((user: any) => user._id) };
  }

  if (input.payment) {
    await applyPaymentFilter(query, input.payment);
  }
  const [rows, total] = await Promise.all([
    Registration.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip((input.page - 1) * input.pageSize)
      .limit(input.pageSize)
      .lean(),
    Registration.countDocuments(query),
  ]);
  const includePayment = isAdmin(actor) || hasRole(actor, "college_poc");
  return {
    rows: await hydrateRegistrations(rows as any, includePayment),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function createCompRegistration(actor: AuthzUser, rawInput: unknown) {
  requireAction(actor, "registration:comp");
  const input = compRegistrationInput.parse(rawInput);
  await connectDb();
  const session = await mongoose.startSession();
  try {
    let registrationId = "";
    await session.withTransaction(async () => {
      const event = await Event.findById(input.eventId).session(session).lean<any>();
      if (!event) throw new StaffError("Event not found.", 404);
      if (event.participation === "team" && !input.teamId)
        throw new StaffError("Choose a confirmed team for this team event.", 400);
      if (event.participation === "solo" && input.teamId)
        throw new StaffError("Solo events cannot use a team selection.", 400);
      const now = new Date();
      if (
        event.status !== "open" ||
        !event.regOpenAt ||
        !event.regCloseAt ||
        event.regOpenAt > now ||
        event.regCloseAt <= now
      )
        throw new StaffError("This event is not open for registration.", 409);
      const user = await User.findOne({
        email: input.email.toLowerCase(),
        deletedAt: { $exists: false },
      }).session(session).lean<any>();
      if (!user) throw new StaffError("The participant must create an account before a comp registration.", 404);
      const collegeId = user.collegeId ? String(user.collegeId) : input.collegeId;
      if (!collegeId) throw new StaffError("Choose the participant's college before continuing.", 400);
      if (await Registration.exists({ userId: user._id, eventId: event._id }).session(session))
        throw new StaffError("This participant already has a registration for the event.", 409);
      let teamId: mongoose.Types.ObjectId | undefined;
      if (event.participation === "team") {
        const team = await Team.findOne({
          _id: input.teamId,
          eventId: event._id,
          status: "confirmed",
        }).session(session).lean<any>();
        if (!team) throw new StaffError("Choose a confirmed team for this event.", 404);
        if (String(team.collegeId) !== collegeId)
          throw new StaffError("The participant and team must belong to the same college.", 409);
        if (team.members.some((member: any) => String(member.userId) === String(user._id)))
          throw new StaffError("This participant is already on the team.", 409);
        const teamUpdate = await Team.updateOne({
          _id: team._id,
          status: "confirmed",
          "members.userId": { $ne: user._id },
          $expr: { $lt: [{ $size: "$members" }, event.teamMax] },
        }, {
          $push: { members: { userId: user._id, status: "joined" } },
        }, { session });
        if (!teamUpdate.modifiedCount)
          throw new StaffError("The team is full or its roster changed.", 409);
        teamId = team._id;
      } else {
        const capacity = await Event.updateOne({
          _id: event._id,
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ["$confirmedCount", 0] }, { $ifNull: ["$heldCount", 0] }, 1] },
              "$capacity",
            ],
          },
        }, { $inc: { confirmedCount: 1 } }, { session });
        if (!capacity.modifiedCount) throw new StaffError("This event is full.", 409);
      }
      const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
      const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
      const [registration] = await Registration.create([{
        userId: user._id,
        eventId: event._id,
        collegeId,
        ...(teamId ? { teamId } : {}),
        status: "confirmed",
        source: "comp",
        qrToken: randomBytes(24).toString("base64url"),
        shortCode: `${code.slice(0, 3)}-${code.slice(3)}`,
      }], { session });
      registrationId = String(registration._id);
      await AuditLog.create([{
        actorId: actor.id,
        action: "registration.comp",
        entityType: "Registration",
        entityId: registration._id,
        after: {
          userId: user._id,
          eventId: event._id,
          ...(teamId ? { teamId } : {}),
          reason: input.reason,
        },
      }], { session });
    });
    return { registrationId };
  } finally {
    await session.endSession();
  }
}

export async function listRegistrationFilterOptions(actor: AuthzUser) {
  const admin = isAdmin(actor);
  const pocCollegeIds = getPocCollegeIds(actor);
  const managerIds = scopedEventIds(actor);
  let eventIds: unknown[] | undefined;
  if (!admin && pocCollegeIds.length) {
    eventIds = await Registration.distinct("eventId", { collegeId: { $in: pocCollegeIds } });
  } else if (!admin && managerIds.length) {
    if (!managerIds.every((eventId) => can(actor, "registration:list", { eventId })))
      throw new StaffError("You cannot access these events.", 403);
    eventIds = managerIds;
  } else if (!admin) {
    throw new StaffError("You cannot access registrations.", 403);
  }
  const [events, colleges] = await Promise.all([
    Event.find(eventIds ? { _id: { $in: eventIds } } : {})
      .select("title participation")
      .sort({ title: 1 })
      .lean(),
    admin ? College.find().select("name").sort({ name: 1 }).lean() : [],
  ]);
  return {
    events: events.map((row: any) => ({
      id: String(row._id),
      title: row.title,
      participation: row.participation,
    })),
    colleges: colleges.map((row: any) => ({ id: String(row._id), name: row.name })),
  };
}

export async function getStaffRegistration(actor: AuthzUser, idInput: unknown) {
  const id = objectId.parse(idInput);
  const row = await Registration.findById(id).lean();
  if (!row) throw new StaffError("Registration not found.", 404);
  requireAction(actor, "registration:list", {
    eventId: String(row.eventId),
    collegeId: String(row.collegeId),
  });
  const includePayment = can(actor, "export:college", {
    collegeId: row.collegeId ? String(row.collegeId) : undefined,
  });
  const [hydrated] = await hydrateRegistrations([row as any], includePayment);
  return includePayment ? hydrated : { ...hydrated, paidAt: null };
}

export async function listStaffEvents(actor: AuthzUser, rawInput: unknown = {}) {
  const input = eventListInput.parse(rawInput);
  const toEventDto = (row: any) => ({
    id: String(row._id),
    title: row.title,
    slug: row.slug,
    description: row.description ?? "",
    rules: row.rules,
    status: row.status,
    regOpenAt: row.regOpenAt,
    regCloseAt: row.regCloseAt,
    collegeApproval: row.collegeApproval,
  });
  if (isAdmin(actor)) {
    const query: Record<string, unknown> = input.q
      ? { title: new RegExp(escapeRegex(input.q), "i") }
      : {};
    if (input.eventId) query._id = input.eventId;
    const rows = await Event.find(query)
      .select("title slug description rules status regOpenAt regCloseAt collegeApproval")
      .sort({ title: 1 })
      .lean();
    return rows.map(toEventDto);
  }
  const managerEvents = scopedEventIds(actor);
  if (managerEvents.length && !managerEvents.every((id) => can(actor, "registration:list", { eventId: id })))
    throw new StaffError("You cannot access these events.", 403);
  if (input.eventId) requireAction(actor, "registration:list", { eventId: input.eventId });
  if (managerEvents.length) {
    const ids = input.eventId ? [input.eventId] : managerEvents;
    const rows = await Event.find({ _id: { $in: ids } })
      .select("title slug description rules status regOpenAt regCloseAt collegeApproval")
      .sort({ title: 1 })
      .lean();
    return rows.map(toEventDto);
  }
  return [];
}

export async function listStaffTeams(
  actor: AuthzUser,
  rawInput: unknown = {},
) {
  const input = teamListInput.parse(rawInput);
  assertScopeInput(actor, input);
  const query: Record<string, unknown> = {};
  const pocCollegeIds = getPocCollegeIds(actor);
  const managerEvents = scopedEventIds(actor);
  const admin = isAdmin(actor);
  if (!admin && pocCollegeIds.length) query.collegeId = { $in: pocCollegeIds };
  else if (!admin && managerEvents.length) query.eventId = input.eventId
    ? input.eventId
    : { $in: managerEvents };
  else {
    if (input.collegeId) query.collegeId = input.collegeId;
    if (input.eventId) query.eventId = input.eventId;
  }
  if (input.collegeId) requireAction(actor, "registration:list", { collegeId: input.collegeId });
  if (isAdmin(actor)) {
    // Admin access is global; explicit filters are checked above.
  } else if (pocCollegeIds.length) {
    if (!pocCollegeIds.some((collegeId) => can(actor, "registration:list", { collegeId })))
      throw new StaffError("You cannot access these teams.", 403);
  } else if (
    !managerEvents.length ||
    !(input.eventId ? [input.eventId] : managerEvents).every((id) =>
      can(actor, "registration:list", { eventId: id }),
    )
  ) {
    throw new StaffError("You cannot access these teams.", 403);
  }
  if (input.q) query.name = new RegExp(escapeRegex(input.q), "i");
  const [teams, total] = await Promise.all([
    Team.find(query)
      .sort({ updatedAt: -1 })
      .skip((input.page - 1) * input.pageSize)
      .limit(input.pageSize)
      .lean(),
    Team.countDocuments(query),
  ]);
  const events = await Event.find({ _id: { $in: teams.map((team: any) => team.eventId) } })
    .select("title feePaise")
    .lean();
  const eventMap = new Map(events.map((event: any) => [String(event._id), event]));
  const userIds = teams.flatMap((team: any) => [
    team.captainId,
    ...team.members.filter((member: any) => member.status === "joined" && member.userId).map((member: any) => member.userId),
  ]);
  const [users, colleges, registrations] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select("name email phone collegeId programme batch gender rollNumber tshirtSize")
      .lean(),
    College.find({ _id: { $in: teams.map((team: any) => team.collegeId) } })
      .select("name")
      .lean(),
    Registration.find({ teamId: { $in: teams.map((team: any) => team._id) } })
      .select("teamId userId status orderId")
      .lean(),
  ]);
  const userMap = new Map(users.map((user: any) => [String(user._id), user]));
  const collegeMap = new Map(colleges.map((college: any) => [String(college._id), college.name]));
  const registrationMap = new Map<string, any[]>();
  for (const registration of registrations as any[]) {
    const list = registrationMap.get(String(registration.teamId)) ?? [];
    list.push(registration);
    registrationMap.set(String(registration.teamId), list);
  }
  const orderIds = (registrations as any[]).map((registration) => registration.orderId).filter(Boolean);
  const orders = await Order.find({ _id: { $in: orderIds } }).select("status").lean();
  const orderMap = new Map(orders.map((order: any) => [String(order._id), order.status]));
  const includePayment = isAdmin(actor) || hasRole(actor, "college_poc");
  const rows = teams.map((team: any) => ({
    id: String(team._id),
    name: team.name,
    event: eventMap.get(String(team.eventId))?.title ?? "Unknown event",
    college: collegeMap.get(String(team.collegeId)) ?? "Unknown college",
    captainId: String(team.captainId),
    status: team.status,
    approval: {
      status: team.collegeApproval?.status ?? "not_required",
      note: team.collegeApproval?.note,
    },
    members: team.members
      .filter((member: any) => member.status === "joined" && member.userId)
      .map((member: any) => {
        const user = userMap.get(String(member.userId));
        const registration = (registrationMap.get(String(team._id)) ?? []).find(
          (item) => String(item.userId) === String(member.userId),
        );
        return {
          id: String(member.userId),
          name: user?.name ?? "",
          email: user?.email ?? "",
          phone: user?.phone ?? "",
          status: registration?.status ?? "unknown",
          paymentStatus: includePayment
            ? registration
              ? paymentLabel(
                  registration,
                  orderMap.get(String(registration.orderId)),
                  eventMap.get(String(team.eventId))?.feePaise === 0,
                )
              : "pending"
            : undefined,
        };
      }),
  }));
  return { rows, total, page: input.page, pageSize: input.pageSize };
}

export async function getStaffTeam(actor: AuthzUser, idInput: unknown) {
  const id = objectId.parse(idInput);
  const team = await Team.findById(id).lean();
  if (!team) throw new StaffError("Team not found.", 404);
  requireAction(actor, "registration:list", {
    eventId: String(team.eventId),
    collegeId: String(team.collegeId),
  });
  const [event, college, registrations, users] = await Promise.all([
    Event.findById(team.eventId).select("title feePaise").lean(),
    College.findById(team.collegeId).select("name").lean(),
    Registration.find({ teamId: team._id }).select("userId status orderId").lean(),
    User.find({
      _id: {
        $in: team.members
          .filter((member: any) => member.status === "joined" && member.userId)
          .map((member: any) => member.userId),
      },
    })
      .select("name email phone gender programme batch rollNumber tshirtSize")
      .lean(),
  ]);
  const includePayment = can(actor, "export:college", {
    collegeId: team.collegeId ? String(team.collegeId) : undefined,
  });
  const orders = includePayment
    ? await Order.find({
        _id: { $in: (registrations as any[]).map((row) => row.orderId).filter(Boolean) },
      })
        .select("status")
        .lean()
    : [];
  const orderMap = new Map(orders.map((order: any) => [String(order._id), order.status]));
  const userMap = new Map(users.map((user: any) => [String(user._id), user]));
  const registrationMap = new Map(
    (registrations as any[]).map((row) => [String(row.userId), row]),
  );
  return {
    id: String(team._id),
    name: team.name,
    status: team.status,
    approval: {
      status: team.collegeApproval?.status ?? "not_required",
      note: team.collegeApproval?.note ?? "",
    },
    event: (event as any)?.title ?? "Unknown event",
    college: (college as any)?.name ?? "Unknown college",
    captainId: String(team.captainId),
    members: team.members
      .filter((member: any) => member.status === "joined" && member.userId)
      .map((member: any) => {
        const user = userMap.get(String(member.userId));
        const registration = registrationMap.get(String(member.userId));
        return {
          id: String(member.userId),
          name: user?.name ?? "",
          email: user?.email ?? "",
          phone: user?.phone ?? "",
          gender: user?.gender ?? "",
          programme: user?.programme ?? "",
          batch: user?.batch ?? "",
          rollNumber: user?.rollNumber ?? "",
          tshirtSize: user?.tshirtSize ?? "",
          registrationStatus: registration?.status ?? "unknown",
          paymentStatus: includePayment
            ? registration
              ? paymentLabel(registration, orderMap.get(String(registration.orderId)), (event as any)?.feePaise === 0)
              : "pending"
            : undefined,
        };
      }),
  };
}

export async function getCollegeDashboard(actor: AuthzUser) {
  const collegeIds = getPocCollegeIds(actor);
  if (
    !collegeIds.length ||
    !collegeIds.some((collegeId) => can(actor, "registration:list", { collegeId }))
  )
    throw new StaffError("A college POC grant is required.", 403);
  const collegeFilter = { collegeId: { $in: collegeIds } };
  const [
    collegeRows,
    participantCount,
    confirmedCount,
    teamCount,
    pendingApproval,
    pendingRegistrationRows,
    checkedInCount,
  ] = await Promise.all([
    College.find({ _id: { $in: collegeIds } }).select("name shortName").lean(),
    Registration.distinct("userId", collegeFilter),
    Registration.countDocuments({ ...collegeFilter, status: "confirmed" }),
    Team.countDocuments(collegeFilter),
    Registration.countDocuments({ ...collegeFilter, status: "pending_college_approval" }),
    Registration.find({ ...collegeFilter, status: "pending_payment" }).select("orderId").lean(),
    Registration.countDocuments({ ...collegeFilter, status: "confirmed", checkedInAt: { $exists: true } }),
  ]);
  const pendingOrderIds = (pendingRegistrationRows as any[])
    .map((row) => row.orderId)
    .filter(Boolean);
  const pendingOrders = pendingOrderIds.length
    ? await Order.find({ _id: { $in: pendingOrderIds }, status: "awaiting_payment" })
        .select("_id")
        .lean()
    : [];
  const pendingOrderSet = new Set(pendingOrders.map((order: any) => String(order._id)));
  const pendingPayment = (pendingRegistrationRows as any[]).filter(
    (row) => row.orderId && pendingOrderSet.has(String(row.orderId)),
  ).length;
  return {
    college: collegeRows.map((college: any) => ({ id: String(college._id), name: college.name })),
    participantCount: participantCount.length,
    confirmedCount,
    teamCount,
    pendingPayment,
    pendingApproval,
    checkedInCount,
  };
}

export async function listCollegeFixtures(actor: AuthzUser) {
  const collegeIds = getPocCollegeIds(actor).filter((collegeId) =>
    can(actor, "registration:list", { collegeId }),
  );
  if (!collegeIds.length) throw new StaffError("A college POC grant is required.", 403);
  await connectDb();
  const events = await Event.find({ status: { $in: ["open", "closed"] } })
    .select("title").lean<{ _id: mongoose.Types.ObjectId; title: string }[]>();
  const eventNames = new Map(events.map((event) => [String(event._id), event.title]));
  const rows = await Fixture.find({
    eventId: { $in: events.map((event) => event._id) },
    "sides.collegeId": { $in: collegeIds },
  }).select("eventId round matchNo status slot.start sides.label sides.collegeId score.sides")
    .sort({ "slot.start": 1, round: 1, matchNo: 1 })
    .lean<{
      _id: mongoose.Types.ObjectId;
      eventId: mongoose.Types.ObjectId;
      round: number;
      matchNo: number;
      status: string;
      slot?: { start?: Date };
      sides: { label: string; collegeId?: mongoose.Types.ObjectId }[];
      score?: { sides?: number[] };
    }[]>();
  return rows.map((row) => ({
    id: String(row._id),
    event: eventNames.get(String(row.eventId)) ?? "Event",
    round: row.round,
    matchNo: row.matchNo,
    status: row.status,
    start: row.slot?.start?.toISOString(),
    sides: row.sides.map((side) => ({
      label: side.label,
      ownCollege: side.collegeId ? collegeIds.includes(String(side.collegeId)) : false,
    })),
    scores: row.score?.sides ?? [],
  }));
}

export async function listCollegeApprovalQueue(actor: AuthzUser) {
  const collegeIds = getPocCollegeIds(actor);
  if (
    !collegeIds.length ||
    !collegeIds.some((collegeId) => can(actor, "registration:list", { collegeId }))
  )
    throw new StaffError("A college POC grant is required.", 403);
  const [events, teams, soloRegistrations] = await Promise.all([
    Event.find({ collegeApproval: true }).select("title").lean(),
    Team.find({
      collegeId: { $in: collegeIds },
      "collegeApproval.status": "pending",
      status: "submitted",
    }).sort({ updatedAt: 1 }).lean(),
    Registration.find({
      collegeId: { $in: collegeIds },
      status: "pending_college_approval",
      teamId: { $exists: false },
    }).sort({ createdAt: 1 }).lean(),
  ]);
  const approvalEventIds = new Set(events.map((event: any) => String(event._id)));
  const filteredTeams = teams.filter((team: any) => approvalEventIds.has(String(team.eventId)));
  const filteredRegistrations = soloRegistrations.filter((registration: any) =>
    approvalEventIds.has(String(registration.eventId)),
  );
  const [teamRows, registrationRows] = await Promise.all([
    Promise.all(filteredTeams.map(async (team: any) => {
      const event = events.find((row: any) => String(row._id) === String(team.eventId)) as any;
      const members = await Registration.find({ teamId: team._id }).select("userId status").lean();
      const users = await User.find({ _id: { $in: members.map((member: any) => member.userId) } })
        .select("name email")
        .lean();
      const userMap = new Map(users.map((user: any) => [String((user as any)._id), user]));
      return {
        kind: "team" as const,
        id: String(team._id),
        event: event?.title ?? "Event",
        name: team.name,
        note: team.collegeApproval?.note ?? "",
        members: members.map((member: any) => {
          const user = userMap.get(String(member.userId)) as any;
          return { name: user?.name ?? "", email: user?.email ?? "", status: member.status };
        }),
      };
    })),
    Promise.all(filteredRegistrations.map(async (registration: any) => {
      const [user, event] = await Promise.all([
        User.findById(registration.userId).select("name email").lean(),
        Event.findById(registration.eventId).select("title").lean(),
      ]);
      return {
        kind: "registration" as const,
        id: String(registration._id),
        event: (event as any)?.title ?? "Event",
        name: (user as any)?.name ?? "",
        email: (user as any)?.email ?? "",
      };
    })),
  ]);
  return [...teamRows, ...registrationRows];
}

export async function listCollegeSchedule(actor: AuthzUser) {
  const collegeIds = getPocCollegeIds(actor);
  if (
    !collegeIds.length ||
    !collegeIds.some((collegeId) => can(actor, "registration:list", { collegeId }))
  )
    throw new StaffError("A college POC grant is required.", 403);
  const registrations = await Registration.find({
    collegeId: { $in: collegeIds },
    status: "confirmed",
  }).select("eventId").lean();
  const eventIds = [...new Set(registrations.map((row: any) => String(row.eventId)))];
  const events = await Event.find({ _id: { $in: eventIds } })
    .select("title slots")
    .sort({ "slots.start": 1 })
    .lean();
  const venueIds = events.flatMap((event: any) => event.slots.map((slot: any) => slot.venueId));
  const venues = await Venue.find({ _id: { $in: venueIds } }).select("name").lean();
  const venueMap = new Map(venues.map((venue: any) => [String(venue._id), venue.name]));
  return events.flatMap((event: any) =>
    event.slots.map((slot: any) => ({
      event: event.title,
      start: slot.start,
      end: slot.end,
      venue: venueMap.get(String(slot.venueId)) ?? "Venue to be announced",
    })),
  ).sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
}

export async function listStaffUsers(actor: AuthzUser, rawInput: unknown) {
  requireAction(actor, "role:assign");
  const { q } = searchInput.parse(rawInput);
  await connectDb();
  const query = q
    ? { $or: [{ email: new RegExp(escapeRegex(q), "i") }, { name: new RegExp(escapeRegex(q), "i") }] }
    : {};
  const users = await User.find({ ...query, deletedAt: { $exists: false } })
    .select("email name collegeId roles")
    .sort({ name: 1, email: 1 })
    .limit(50)
    .lean();
  const eventIds = (users as any[]).flatMap((user) =>
    user.roles.flatMap((grant: any) => grant.eventIds ?? []),
  );
  const collegeIds = (users as any[]).map((user) => user.collegeId).filter(Boolean);
  const [events, colleges] = await Promise.all([
    Event.find({ _id: { $in: eventIds } }).select("title").lean(),
    College.find({ _id: { $in: collegeIds } }).select("name").lean(),
  ]);
  const eventMap = new Map(events.map((row: any) => [String(row._id), row.title]));
  const collegeMap = new Map(colleges.map((row: any) => [String(row._id), row.name]));
  const pocUsers = await User.find({ "roles.role": "college_poc" })
    .select("name email roles")
    .lean();
  const pocsByCollege = new Map<string, Array<{ name: string; email: string }>>();
  for (const user of pocUsers as any[]) {
    for (const grant of user.roles.filter((item: any) => item.role === "college_poc")) {
      const key = String(grant.collegeId);
      const list = pocsByCollege.get(key) ?? [];
      list.push({ name: user.name ?? "", email: user.email });
      pocsByCollege.set(key, list);
    }
  }
  return {
    users: (users as any[]).map((user) => ({
      id: String(user._id),
      name: user.name ?? "",
      email: user.email,
      roles: user.roles.map((grant: any) => ({
        role: grant.role,
        eventIds: (grant.eventIds ?? []).map(String),
        events: (grant.eventIds ?? []).map((id: unknown) => eventMap.get(String(id)) ?? "Unknown event"),
        collegeId: grant.collegeId ? String(grant.collegeId) : undefined,
        college: grant.collegeId ? collegeMap.get(String(grant.collegeId)) : undefined,
      })),
    })),
    colleges: (await College.find().select("name shortName").sort({ name: 1 }).lean()).map(
      (row: any) => ({ id: String(row._id), name: row.name, shortName: row.shortName }),
    ),
    events: (await Event.find().select("title").sort({ title: 1 }).lean()).map((row: any) => ({
      id: String(row._id),
      title: row.title,
    })),
    pocsByCollege: Object.fromEntries(pocsByCollege),
  };
}

export async function changeStaffRole(actor: AuthzUser, rawInput: unknown) {
  requireAction(actor, "role:assign");
  const input = roleGrantInput.parse(rawInput);
  const scope = normaliseRoleScope(input);
  await connectDb();
  const session = await mongoose.startSession();
  try {
    let updatedRoles: unknown;
    await session.withTransaction(async () => {
      // Serializes role mutations so two concurrent revocations cannot both remove the last admin.
      await Counter.updateOne(
        { _id: "role-assignment" },
        { $inc: { sequence: 1 } },
        { upsert: true, session },
      );
      const user = await User.findOne({
        _id: new mongoose.Types.ObjectId(input.userId),
        deletedAt: { $exists: false },
      }).session(session);
      if (!user) throw new StaffError("User not found.", 404);
      if ("eventIds" in scope && scope.eventIds?.length) {
        const found = await Event.countDocuments({ _id: { $in: scope.eventIds } }).session(session);
        if (found !== scope.eventIds.length)
          throw new StaffError("One or more selected events no longer exist.", 400);
      }
      if ("collegeId" in scope) {
        const collegeExists = await College.exists({ _id: scope.collegeId }).session(session);
        if (!collegeExists) throw new StaffError("College not found.", 404);
      }
      const before = user.roles.map((grant: any) => grant.toObject?.() ?? grant);
      const target = { ...scope, grantedBy: actor.id, grantedAt: new Date() };
      if (input.operation === "grant") {
        if (!user.roles.some((grant: any) => isSameGrant(grant.toObject?.() ?? grant, scope)))
          user.roles.push(target as any);
      } else {
        const match = user.roles.findIndex((grant: any) =>
          isSameGrant(grant.toObject?.() ?? grant, scope),
        );
        if (match < 0) throw new StaffError("That role grant no longer exists.", 404);
        if (input.role === "admin") {
          const adminCount = await User.countDocuments({
            "roles.role": "admin",
            deletedAt: { $exists: false },
          }).session(session);
          if (!canRemoveAdmin(adminCount, input.role))
            throw new StaffError("The last active admin cannot be removed.", 409);
        }
        user.roles.splice(match, 1);
      }
      await user.save({ session });
      const after = user.roles.map((grant: any) => grant.toObject?.() ?? grant);
      await AuditLog.create(
        [
          {
            actorId: actor.id,
            action: `role:${input.operation}`,
            entityType: "User",
            entityId: user._id,
            before,
            after,
          },
        ],
        { session },
      );
      updatedRoles = after;
    });
    return { ok: true, roles: updatedRoles };
  } finally {
    await session.endSession();
  }
}

export async function updateEventContent(actor: AuthzUser, eventInput: unknown, rawInput: unknown) {
  const eventId = objectId.parse(eventInput);
  const input = eventContentInput.parse(rawInput);
  requireAction(actor, "event:edit-content", { eventId });
  await connectDb();
  const session = await mongoose.startSession();
  try {
    let updated: unknown;
    await session.withTransaction(async () => {
      const event = await Event.findById(eventId)
        .select("title description rules status regCloseAt")
        .session(session)
        .lean();
      if (!event) throw new StaffError("Event not found.", 404);
      const before = {
        description: (event as any).description,
        rules: (event as any).rules,
        status: (event as any).status,
        regCloseAt: (event as any).regCloseAt,
      };
      const update: Record<string, unknown> = {};
      if (input.description !== undefined) update.description = input.description;
      if (input.rules !== undefined) update.rules = input.rules;
      if (input.closeRegistration) {
        update.status = "closed";
        update.regCloseAt = new Date();
      }
      const after = await Event.findByIdAndUpdate(
        eventId,
        { $set: update },
        { new: true, session },
      )
        .select("title description rules status regCloseAt")
        .lean();
      await AuditLog.create(
        [
          {
            actorId: actor.id,
            action: "event:content-updated",
            entityType: "Event",
            entityId: new mongoose.Types.ObjectId(eventId),
            before,
            after: {
              description: (after as any)?.description,
              rules: (after as any)?.rules,
              status: (after as any)?.status,
              regCloseAt: (after as any)?.regCloseAt,
            },
          },
        ],
        { session },
      );
      updated = after;
    });
    return updated;
  } finally {
    await session.endSession();
  }
}

export async function getAdminFinance(actor: AuthzUser) {
  requireAction(actor, "finance:read");
  await connectDb();
  const orders = await Order.find()
    .select("userId lines totalPaise status amountRefundedPaise amountRefundPendingPaise createdAt")
    .lean();
  const [payments, refunds, registrations] = await Promise.all([
    Payment.find().select("orderId status").lean(),
    Refund.find().select("orderId amountPaise status").lean(),
    Registration.find({
      _id: {
        $in: (orders as any[]).flatMap((order) => [
          ...(order.registrationIds ?? []),
          ...(order.lines ?? []).flatMap((line: any) => line.registrationIds ?? []),
        ]),
      },
    })
      .select("collegeId")
      .lean(),
  ]);
  const capturedOrderIds = new Set(
    (payments as any[])
      .filter((payment) => payment.status === "captured")
      .map((payment) => String(payment.orderId)),
  );
  const registrationCollegeMap = new Map(
    (registrations as any[]).map((registration) => [
      String(registration._id),
      String(registration.collegeId ?? ""),
    ]),
  );
  const collegeIds = [...new Set([...registrationCollegeMap.values()].filter(Boolean))];
  const colleges = await College.find({ _id: { $in: collegeIds } }).select("name").lean();
  const collegeNames = new Map(colleges.map((college: any) => [String(college._id), college.name]));
  const eventTotals = new Map<string, { event: string; gross: number; refunds: number }>();
  const collegeTotals = new Map<string, { college: string; gross: number; refunds: number }>();
  let gross = 0;
  let refunded = 0;
  let pending = 0;
  let failed = 0;
  for (const order of orders as any[]) {
    if (["created", "awaiting_payment"].includes(order.status)) pending++;
    if (order.status === "failed") failed++;
    if (!capturedOrderIds.has(String(order._id))) continue;
    gross += order.totalPaise;
    refunded += order.amountRefundedPaise ?? 0;
    const linkedRegistrationIds = [
      ...(order.registrationIds ?? []),
      ...(order.lines ?? []).flatMap((line: any) => line.registrationIds ?? []),
    ];
    const collegeId = linkedRegistrationIds
      .map((id: unknown) => registrationCollegeMap.get(String(id)))
      .find(Boolean) ?? "";
    const collegeName = collegeNames.get(collegeId) ?? "Unknown college";
    const collegeTotal = collegeTotals.get(collegeName) ?? { college: collegeName, gross: 0, refunds: 0 };
    collegeTotal.gross += order.totalPaise;
    collegeTotal.refunds += order.amountRefundedPaise ?? 0;
    collegeTotals.set(collegeName, collegeTotal);
    for (const line of order.lines ?? []) {
      const eventId = String(line.eventId);
      const eventTotal = eventTotals.get(eventId) ?? {
        event: line.eventTitle,
        gross: 0,
        refunds: 0,
      };
      eventTotal.gross += line.amountPaise ?? 0;
      eventTotal.refunds += order.totalPaise
        ? Math.round(((order.amountRefundedPaise ?? 0) * (line.amountPaise ?? 0)) / order.totalPaise)
        : 0;
      eventTotals.set(eventId, eventTotal);
    }
  }
  const refundTotals = new Map<string, number>();
  for (const refund of refunds as any[]) {
    if (refund.status === "processed")
      refundTotals.set(
        String(refund.orderId),
        (refundTotals.get(String(refund.orderId)) ?? 0) + refund.amountPaise,
      );
  }
  const recentOrders = await Order.find({ status: { $in: ["paid", "partially_refunded", "refunded"] } })
    .select("userId lines totalPaise status amountRefundedPaise amountRefundPendingPaise")
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();
  const recentUserIds = (recentOrders as any[]).map((order) => order.userId);
  const recentUsers = await User.find({ _id: { $in: recentUserIds } }).select("name email").lean();
  const recentUserMap = new Map(
    recentUsers.map((user: any) => [String(user._id), { name: user.name ?? "", email: user.email }]),
  );
  return {
    grossPaise: gross,
    refundsPaise: refunded,
    netPaise: gross - refunded,
    pendingOrders: pending,
    failedOrders: failed,
    byEvent: [...eventTotals.values()],
    byCollege: [...collegeTotals.values()],
    recentOrders: (recentOrders as any[]).map((order) => ({
      id: String(order._id),
      buyer: recentUserMap.get(String(order.userId)) ?? { name: "", email: "" },
      eventTitles: [
        ...new Set<string>((order.lines ?? []).map((line: any) => String(line.eventTitle))),
      ],
      totalPaise: order.totalPaise,
      refundedPaise: refundTotals.get(String(order._id)) ?? order.amountRefundedPaise ?? 0,
      pendingRefundPaise: order.amountRefundPendingPaise ?? 0,
      remainingRefundablePaise: Math.max(
        0,
        order.totalPaise -
          (refundTotals.get(String(order._id)) ?? order.amountRefundedPaise ?? 0) -
          (order.amountRefundPendingPaise ?? 0),
      ),
      status: order.status,
    })),
    refreshedAt: new Date(),
  };
}

export async function listAdminAudit(actor: AuthzUser, rawInput: unknown = {}) {
  requireAction(actor, "audit:read");
  const input = z.object({
    action: z.string().trim().max(100).optional(),
    entityType: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
  }).parse(rawInput);
  await connectDb();
  const query: Record<string, unknown> = {};
  if (input.action) query.action = new RegExp(escapeRegex(input.action), "i");
  if (input.entityType) query.entityType = input.entityType;
  const [rows, total] = await Promise.all([
    AuditLog.find(query)
      .sort({ at: -1 })
      .skip((input.page - 1) * 50)
      .limit(50)
      .lean(),
    AuditLog.countDocuments(query),
  ]);
  return {
    rows: rows.map((row: any) => ({
      id: String(row._id),
      actorId: String(row.actorId),
      action: row.action,
      entityType: row.entityType,
      entityId: String(row.entityId),
      before: serialiseAuditValue(row.before),
      after: serialiseAuditValue(row.after),
      at: row.at,
    })),
    total,
    page: input.page,
  };
}

export async function exportStaffCsv(actor: AuthzUser, rawInput: unknown) {
  const input = parseListInput(rawInput);
  authorizeRegistrationList(actor, input);
  const poc = hasRole(actor, "college_poc") && !isAdmin(actor);
  const manager = hasRole(actor, "event_manager") && !isAdmin(actor);
  const scope = poc ? "college" : manager ? "event" : input.scope ?? (input.collegeId ? "college" : "event");
  if (scope === "college" && isAdmin(actor) && !input.collegeId)
    throw new StaffError("Choose a college for this export.", 400);
  const action = scope === "college" ? "export:college" : "export:event";
  if (
    !can(actor, action, {
    ...(input.eventId ? { eventId: input.eventId } : {}),
    ...(input.collegeId ? { collegeId: input.collegeId } : {}),
    })
  ) {
    const collegeIds = getPocCollegeIds(actor);
    const permitted = poc
      ? collegeIds.some((collegeId) => can(actor, action, { collegeId }))
      : scopedEventIds(actor).every((eventId) => can(actor, action, { eventId }));
    if (!permitted) throw new StaffError("You cannot export these registrations.", 403);
  }
  const query = registrationQuery(actor, input);
  if (input.status) query.status = input.status;
  if (input.q) {
    const regex = new RegExp(escapeRegex(input.q), "i");
    const matches = await User.find({ $or: [{ name: regex }, { email: regex }] }).select("_id").lean();
    query.userId = { $in: matches.map((user: any) => user._id) };
  }
  if (input.payment) {
    if (!isAdmin(actor) && !poc)
      throw new StaffError("Payment status filters are not available to event managers.", 403);
    await applyPaymentFilter(query, input.payment);
  }
  const registrations = await Registration.find(query).sort({ createdAt: -1 }).limit(10_000).lean();
  const rows = await hydrateRegistrations(
    registrations as any,
    poc || isAdmin(actor),
  );
  const hasPaymentColumns = poc || isAdmin(actor);
  const header = [
    "Name",
    "Email",
    "Phone",
    "College",
    ...(poc ? ["Gender", "Programme", "Batch", "Roll number", "T-shirt size"] : []),
    "Event",
    "Team",
    "Registration status",
    ...(hasPaymentColumns ? ["Payment status"] : []),
    "Check-in status",
    ...(!poc ? ["Check-in time"] : []),
  ];
  const data = rows.map((row: any) => [
    row.user?.name,
    row.user?.email,
    row.user?.phone,
    row.college?.name,
    ...(poc
      ? [
          row.user?.gender,
          row.user?.programme,
          row.user?.batch,
          row.user?.rollNumber,
          row.user?.tshirtSize,
        ]
      : []),
    row.event?.title,
    row.team?.name,
    row.status,
    ...(hasPaymentColumns ? [row.paymentStatus] : []),
    row.checkedInAt ? "Checked in" : "-",
    ...(!poc ? [row.checkedInAt ? new Date(row.checkedInAt).toISOString() : ""] : []),
  ]);
  const scopeName = poc
    ? `college${getPocCollegeIds(actor).length === 1 ? `-${getPocCollegeIds(actor)[0]}` : "-multiple"}`
    : scope === "college"
      ? `college-${input.collegeId}`
      : input.eventId
      ? `event-${input.eventId}`
      : manager
        ? "events"
        : "all";
  const now = new Date();
  const stamp = `${now.toISOString().slice(0, 10).replaceAll("-", "")}-${now
    .toISOString()
    .slice(11, 16)
    .replace(":", "")}`;
  const filename = `aarohan26-${scopeName}-${stamp}-${actor.id}.csv`;
  const entityId = new mongoose.Types.ObjectId();
  await AuditLog.create({
    actorId: actor.id,
    action: "export:csv",
    entityType: "Export",
    entityId,
    after: {
      scope: scopeName,
      filters: {
        eventId: input.eventId,
        collegeId: poc ? getPocCollegeIds(actor) : input.collegeId,
        status: input.status,
        searchUsed: Boolean(input.q),
      },
      rowCount: rows.length,
    },
  });
  return { filename, csv: toCsv([header, ...data]) };
}

export async function listAdminReferenceData(actor: AuthzUser) {
  requireAction(actor, "event:create");
  await connectDb();
  const [users, colleges, sports, venues, events, festSettings] = await Promise.all([
    User.countDocuments({ deletedAt: { $exists: false } }),
    College.find().sort({ name: 1 }).lean(),
    Sport.find().sort({ name: 1 }).lean(),
    Venue.find().sort({ name: 1 }).lean(),
    Event.find().sort({ title: 1 }).lean(),
    FestSettings.findById("fest").lean(),
  ]);
  return { users, colleges, sports, venues, events, festSettings };
}
