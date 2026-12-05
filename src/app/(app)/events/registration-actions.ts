"use server";

import { z } from "zod";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { User } from "@/models/User";
import { connectDb } from "@/lib/db";
import { getNow } from "@/lib/clock";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { getServerEnv } from "@/lib/env";
import { consumeRateLimit } from "@/lib/rate-limit";
import { profileSchema } from "@/lib/profile";
import { checkEligibility, idSchema } from "@/lib/registration-rules";
import { currentUser } from "@/server/current-user";
import { createTeam, joinTeam, registerSolo, RegistrationError } from "@/server/registration";

export type RegistrationActionResult = {
  ok?: boolean;
  message?: string;
  missing?: string[];
  status?: string;
  inviteCode?: string;
  clashes?: string[];
  colleges?: { id: string; name: string }[];
  needsTerms?: boolean;
  blocked?: string[];
  warnings?: string[];
};

async function phoneReuseWarnings(userId: string, phone?: string) {
  if (!phone) return undefined;
  const reused = await User.exists({
    _id: { $ne: userId },
    phone,
    deletedAt: { $exists: false },
  });
  return reused ? ["This phone number is already used by another participant. Please verify it."] : undefined;
}

async function registrationActionAllowed(userId: string) {
  return consumeRateLimit(`registration-actions:${userId}`, 30, 60_000);
}

export async function beginRegistration(input: unknown): Promise<RegistrationActionResult> {
  const user = await currentUser();
  if (!user) return { message: "Sign in before registering." };
  const parsed = z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("preview"), eventId: z.string() }),
      z.object({ kind: z.literal("solo"), eventId: z.string() }),
      z.object({ kind: z.literal("create"), eventId: z.string(), name: z.string() }),
      z.object({ kind: z.literal("join"), code: z.string(), eventId: z.string() }),
    ])
    .safeParse(input);
  if (!parsed.success) return { message: "Check your details and try again." };
  if (!(await registrationActionAllowed(user.id)))
    return { message: "Too many registration attempts. Try again shortly." };
  try {
    if (parsed.data.kind === "preview") {
      const eventId = idSchema.parse(parsed.data.eventId);
      await connectDb();
      const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
      const [person, event, existing] = await Promise.all([
        User.findOne({ _id: user.id, deletedAt: { $exists: false } })
          .select("+idDocKey")
          .lean(),
        Event.findOne({ _id: eventId, ...demoFilter }).lean(),
        Registration.findOne({ userId: user.id, eventId }).lean(),
      ]);
      if (!person || !event) return { message: "Event or profile not found." };
      const eligibility = checkEligibility(person, event, getNow(), Boolean(existing));
      if (!eligibility.ok) {
        const colleges = eligibility.missing.includes("college")
          ? await College.find({ registrationEnabled: true })
              .sort({ name: 1 })
              .lean<{ _id: { toString(): string }; name: string }[]>()
          : [];
        return {
          message: eligibility.reason,
          missing: eligibility.missing,
          colleges: colleges.map((item) => ({ id: String(item._id), name: item.name })),
          needsTerms: !person.consent?.terms,
        };
      }
      const registrations = await Registration.find({
        userId: user.id,
        status: { $in: ["draft", "pending_college_approval", "pending_payment", "confirmed"] },
      })
        .select("eventId")
        .lean<{ eventId: { toString(): string } }[]>();
      const otherEvents = await Event.find({
        _id: { $in: registrations.map((row) => row.eventId) },
        ...demoFilter,
      })
        .select("title slots")
        .lean<{ title: string; slots: { start: Date; end: Date }[] }[]>();
      const clashes = otherEvents
        .filter((other) =>
          other.slots.some((a) =>
            event.slots.some((b: { start: Date; end: Date }) => a.start < b.end && b.start < a.end),
          ),
        )
        .map((other) => other.title);
      return { ok: true, clashes, warnings: await phoneReuseWarnings(user.id, person.phone) };
    }
    if (parsed.data.kind === "solo") {
      const result = await registerSolo(user, parsed.data.eventId);
      return { ok: true, status: result.status };
    }

    if (parsed.data.kind === "create") {
      const result = await createTeam(user, parsed.data.eventId, parsed.data.name);
      return { ok: true, inviteCode: result.inviteCode };
    }

    await joinTeam(user, parsed.data.code, parsed.data.eventId);
    return {
      ok: true,
      message: "You joined the team. The captain can submit it when it is ready.",
    };
  } catch (error) {
    if (error instanceof RegistrationError)
      return { message: error.message, missing: error.missing };
    if (error instanceof z.ZodError)
      return { message: error.issues[0]?.message ?? "Check your details." };
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000)
      return { message: "A registration or team with these details already exists." };
    throw error;
  }
}

export async function previewSelection(input: unknown): Promise<RegistrationActionResult> {
  const user = await currentUser();
  if (!user) return { message: "Please sign in again." };
  const parsed = z.array(idSchema).min(1).max(100).safeParse(input);
  if (!parsed.success) return { message: "Choose at least one event." };
  if (!(await registrationActionAllowed(user.id)))
    return { message: "Too many registration attempts. Try again shortly." };
  await connectDb();
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const [person, events, registrations] = await Promise.all([
    User.findOne({ _id: user.id, deletedAt: { $exists: false } })
      .select("+idDocKey")
      .lean(),
    Event.find({ _id: { $in: parsed.data }, ...demoFilter }).lean(),
    Registration.find({ userId: user.id, eventId: { $in: parsed.data } })
      .select("eventId")
      .lean<{ eventId: { toString(): string } }[]>(),
  ]);
  if (!person || events.length !== new Set(parsed.data).size)
    return { message: "An event or profile could not be found." };
  const existing = new Set(registrations.map((row) => String(row.eventId)));
  const warnings = await phoneReuseWarnings(user.id, person.phone);
  const missing = new Set<string>();
  const blocked: string[] = [];
  for (const event of events) {
    const result = checkEligibility(person, event, getNow(), existing.has(String(event._id)));
    if (!result.ok && result.missing.length) result.missing.forEach((field) => missing.add(field));
    else if (!result.ok) blocked.push(`${event.title}: ${result.reason}`);
  }
  const colleges = missing.has("college")
    ? await College.find({ registrationEnabled: true }).sort({ name: 1 }).lean<{ _id: { toString(): string }; name: string }[]>()
    : [];
  return {
    ok: missing.size === 0,
    missing: [...missing],
    blocked,
    warnings,
    colleges: colleges.map((item) => ({ id: String(item._id), name: item.name })),
    needsTerms: !person.consent?.terms,
  };
}

export async function saveMissingDetails(
  eventInput: unknown,
  input: unknown,
): Promise<RegistrationActionResult> {
  const user = await currentUser();
  if (!user) return { message: "Please sign in again." };
  const parsed = z
    .object({
      eventId: z.union([idSchema, z.array(idSchema).min(1).max(100)]),
      fields: z.record(z.string(), z.string()),
      terms: z.boolean().default(false),
    })
    .safeParse({
      ...(typeof input === "object" && input !== null ? input : {}),
      eventId: eventInput,
    });
  if (!parsed.success) return { message: "Check your details." };
  if (!(await registrationActionAllowed(user.id)))
    return { message: "Too many registration attempts. Try again shortly." };
  await connectDb();
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const eventIds =
    typeof parsed.data.eventId === "string" ? [parsed.data.eventId] : parsed.data.eventId;
  const [person, events, registrations] = await Promise.all([
    User.findOne({ _id: user.id, deletedAt: { $exists: false } })
      .select("+idDocKey")
      .lean(),
    Event.find({ _id: { $in: eventIds }, ...demoFilter }).lean(),
    Registration.find({ userId: user.id, eventId: { $in: eventIds } })
      .select("eventId")
      .lean<{ eventId: { toString(): string } }[]>(),
  ]);
  if (!person || events.length !== new Set(eventIds).size)
    return { message: "Event or profile not found." };
  const existing = new Set(registrations.map((row) => String(row.eventId)));
  const checks = events.map((event) =>
    checkEligibility(person, event, getNow(), existing.has(String(event._id))),
  );
  const allMissing = [...new Set(checks.flatMap((check) => check.missing))];
  if (!allMissing.length) return { ok: true };
  if (allMissing.includes("idDoc"))
    return { message: "Upload your college ID before continuing.", missing: allMissing };
  const fields = parsed.data.fields;
  const missing = new Set(allMissing);
  const choose = (key: string, previous: string | undefined, field = key) =>
    missing.has(field) ? (fields[key] ?? "") : (previous ?? "");
  const profile = profileSchema.safeParse({
    name: choose("name", person.name),
    collegeId: choose("collegeId", person.collegeId?.toString(), "college"),
    programme: choose("programme", person.programme),
    batch: person.batch ?? "",
    phone: choose("phone", person.phone),
    gender: choose("gender", person.gender),
    rollNumber: choose("rollNumber", person.rollNumber),
    tshirtSize: choose("tshirtSize", person.tshirtSize),
    emergencyName: choose("emergencyName", person.emergencyContact?.name, "emergencyContact"),
    emergencyPhone: choose("emergencyPhone", person.emergencyContact?.phone, "emergencyContact"),
    emergencyRelation: choose(
      "emergencyRelation",
      person.emergencyContact?.relation,
      "emergencyContact",
    ),
    terms: parsed.data.terms,
    marketing: !!person.consent?.marketing,
  });
  if (!profile.success)
    return {
      message: profile.error.issues[0]?.message ?? "Check your details.",
      missing: allMissing,
    };
  if (!person.consent?.terms && !parsed.data.terms)
    return { message: "Please accept the terms and privacy notice.", missing: allMissing };
  if (
    missing.has("college") &&
    !(await College.exists({ _id: profile.data.collegeId, registrationEnabled: true }))
  )
    return { message: "Choose an available college.", missing: allMissing };
  const update: Record<string, unknown> = {};
  for (const field of [
    "name",
    "programme",
    "phone",
    "gender",
    "rollNumber",
    "tshirtSize",
  ] as const) {
    if (missing.has(field)) update[field] = profile.data[field];
  }
  if (missing.has("college")) update.collegeId = profile.data.collegeId;
  if (missing.has("emergencyContact"))
    update.emergencyContact = {
      name: profile.data.emergencyName,
      phone: profile.data.emergencyPhone,
      relation: profile.data.emergencyRelation,
    };
  if (!person.consent?.terms)
    update.consent = { terms: true, privacy: true, marketing: false, at: getNow() };
  const remaining = [
    ...new Set(
      events.flatMap(
        (event) =>
          checkEligibility(
            { ...person, ...update },
            event,
            getNow(),
            existing.has(String(event._id)),
          ).missing,
      ),
    ),
  ];
  if (remaining.length)
    return { message: "Complete the required profile details.", missing: remaining };
  await User.updateOne({ _id: user.id, deletedAt: { $exists: false } }, { $set: update });
  return { ok: true, warnings: await phoneReuseWarnings(user.id, profile.data.phone) };
}
