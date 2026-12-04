import { createHash } from "node:crypto";
import { College } from "../src/models/College";
import { Event } from "../src/models/Event";
import { Registration } from "../src/models/Registration";
import { Team } from "../src/models/Team";
import { User } from "../src/models/User";

type CollegeSlug =
  "iim-ranchi" | "iim-calcutta" | "iim-bodh-gaya" | "iim-sambalpur" | "iim-shillong";

const participant = (index: number, collegeSlug: CollegeSlug, gender: "male" | "female") => ({
  email: `demo-participant-${index.toString().padStart(2, "0")}@example.invalid`,
  name: `Demo Participant ${index.toString().padStart(2, "0")}`,
  collegeSlug,
  programme: "MBA",
  batch: "2027",
  gender,
  rollNumber: `DEMO-${index.toString().padStart(3, "0")}`,
});

export const demoParticipants = [
  participant(1, "iim-ranchi", "male"),
  participant(2, "iim-ranchi", "male"),
  participant(3, "iim-ranchi", "male"),
  participant(4, "iim-ranchi", "male"),
  participant(5, "iim-ranchi", "male"),
  participant(6, "iim-ranchi", "male"),
  participant(7, "iim-ranchi", "male"),
  participant(8, "iim-ranchi", "male"),
  participant(9, "iim-ranchi", "male"),
  participant(10, "iim-ranchi", "male"),
  participant(11, "iim-ranchi", "male"),
  participant(12, "iim-calcutta", "male"),
  participant(13, "iim-calcutta", "female"),
  participant(14, "iim-calcutta", "male"),
  participant(15, "iim-bodh-gaya", "female"),
  participant(16, "iim-bodh-gaya", "female"),
  participant(17, "iim-bodh-gaya", "female"),
  participant(18, "iim-sambalpur", "male"),
  participant(19, "iim-sambalpur", "female"),
  participant(20, "iim-sambalpur", "male"),
  participant(21, "iim-shillong", "male"),
  participant(22, "iim-shillong", "female"),
  participant(23, "iim-shillong", "male"),
  participant(24, "iim-shillong", "female"),
];

type SeededUser = {
  _id: unknown;
  email: string;
};

function token(label: string) {
  return createHash("sha256").update(label).digest("base64url").slice(0, 22);
}

function shortCode(label: string) {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const bytes = createHash("sha256").update(label).digest();
  const code = [...bytes.subarray(0, 6)].map((value) => alphabet[value % alphabet.length]).join("");
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

async function eventBySlug(slug: string) {
  const event = await Event.findOne({ slug });
  if (!event) throw new Error(`Run the base seed first; event ${slug} is missing.`);
  return event;
}

async function upsertRegistration(
  user: SeededUser,
  event: Awaited<ReturnType<typeof eventBySlug>>,
  collegeId: unknown,
  status: "draft" | "pending_college_approval" | "pending_payment" | "confirmed",
  teamId?: unknown,
) {
  const marker = `${String(user._id)}:${String(event._id)}`;
  const confirmed = status === "confirmed";
  const unset = confirmed
    ? {}
    : {
        qrToken: 1,
        shortCode: 1,
        ...(!teamId ? { teamId: 1 } : {}),
      };
  await Registration.updateOne(
    { userId: user._id, eventId: event._id, isDemo: true },
    {
      $set: {
        userId: user._id,
        eventId: event._id,
        collegeId,
        status,
        source: "self",
        isDemo: true,
        ...(teamId ? { teamId } : {}),
        ...(confirmed
          ? {
              qrToken: token(marker),
              shortCode: shortCode(marker),
            }
          : {}),
      },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
    { upsert: true },
  );
}

export async function seedDemoAttendees() {
  await Promise.all([User.init(), Team.init(), Registration.init()]);
  const colleges = await College.find();
  const collegeBySlug = new Map(colleges.map((college) => [college.slug, college]));
  const users: SeededUser[] = [];
  for (const profile of demoParticipants) {
    const college = collegeBySlug.get(profile.collegeSlug);
    if (!college) throw new Error(`Demo college ${profile.collegeSlug} is missing.`);
    const user = await User.findOneAndUpdate(
      { email: profile.email },
      {
        $set: {
          name: profile.name,
          collegeId: college._id,
          programme: profile.programme,
          batch: profile.batch,
          gender: profile.gender,
          rollNumber: profile.rollNumber,
          roles: [{ role: "participant" }],
          consent: { terms: true, privacy: true, marketing: false, at: new Date(0) },
          isDemo: true,
        },
        $unset: { deletedAt: 1 },
      },
      { upsert: true, returnDocument: "after" },
    );
    users.push(user);
  }

  const admin = await User.findOneAndUpdate(
    { email: "demo-admin@example.invalid" },
    {
      $set: {
        name: "Demo Admin",
        roles: [{ role: "admin" }],
        isDemo: true,
      },
      $unset: { deletedAt: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );
  const managerEvents = await Event.find().select("_id");
  const manager = await User.findOneAndUpdate(
    { email: "demo-event-manager@example.invalid" },
    {
      $set: {
        name: "Demo Event Manager",
        roles: [{ role: "event_manager", eventIds: managerEvents.map((event) => event._id) }],
        isDemo: true,
      },
      $unset: { deletedAt: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );
  const ranchi = collegeBySlug.get("iim-ranchi");
  if (!ranchi) throw new Error("Demo host college is missing.");
  await User.findOneAndUpdate(
    { email: "demo-poc-ranchi@example.invalid" },
    {
      $set: {
        name: "Demo College POC",
        collegeId: ranchi._id,
        roles: [{ role: "college_poc", collegeId: ranchi._id }],
        isDemo: true,
      },
      $unset: { deletedAt: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );

  const cricket = await eventBySlug("demo-catalog-cricket-men");
  const cricketMembers = users.slice(0, 11);
  const cricketTeam = await Team.findOneAndUpdate(
    { eventId: cricket._id, name: "Demo IIM Ranchi XI", isDemo: true },
    {
      $set: {
        eventId: cricket._id,
        collegeId: ranchi._id,
        name: "Demo IIM Ranchi XI",
        captainId: cricketMembers[0]._id,
        inviteCode: "DEMOCRIC",
        members: cricketMembers.map((user) => ({ userId: user._id, status: "joined" })),
        collegeApproval: { status: "pending" },
        status: "submitted",
        isDemo: true,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  for (const user of cricketMembers) {
    await upsertRegistration(
      user,
      cricket,
      ranchi._id,
      "pending_college_approval",
      cricketTeam._id,
    );
  }

  const basketball = await eventBySlug("demo-catalog-basketball-3x3-mixed");
  const basketballMembers = users.slice(11, 14);
  const calcutta = collegeBySlug.get("iim-calcutta");
  if (!calcutta) throw new Error("Demo IIM Calcutta college is missing.");
  const basketballTeam = await Team.findOneAndUpdate(
    { eventId: basketball._id, name: "Demo Calcutta Hoops", isDemo: true },
    {
      $set: {
        eventId: basketball._id,
        collegeId: calcutta._id,
        name: "Demo Calcutta Hoops",
        captainId: basketballMembers[0]._id,
        inviteCode: "DEMOHOOP",
        members: basketballMembers.map((user) => ({ userId: user._id, status: "joined" })),
        collegeApproval: { status: "not_required" },
        status: "submitted",
        sharePaise: 6667,
        isDemo: true,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  for (const user of basketballMembers) {
    await upsertRegistration(user, basketball, calcutta._id, "pending_payment", basketballTeam._id);
  }

  const tableTennis = await eventBySlug("demo-catalog-table-tennis-singles-mixed");
  for (const user of [users[14], users[17], users[20], users[23]]) {
    const profile = demoParticipants.find((item) => item.email === user?.email);
    const college = profile ? collegeBySlug.get(profile.collegeSlug) : undefined;
    if (!user || !college) throw new Error("Demo table tennis participant is missing.");
    await upsertRegistration(user, tableTennis, college._id, "confirmed");
  }
  const badmintonMen = await eventBySlug("demo-catalog-badminton-singles-men");
  for (const user of [users[11], users[13]]) {
    if (!user) throw new Error("Demo badminton participant is missing.");
    await upsertRegistration(user, badmintonMen, calcutta._id, "pending_payment");
  }
  const badmintonWomen = await eventBySlug("demo-catalog-badminton-singles-women");
  const bodhGaya = collegeBySlug.get("iim-bodh-gaya");
  if (!bodhGaya) throw new Error("Demo IIM Bodh Gaya college is missing.");
  for (const user of [users[14], users[15], users[16]]) {
    if (!user) throw new Error("Demo badminton participant is missing.");
    await upsertRegistration(user, badmintonWomen, bodhGaya._id, "pending_payment");
  }

  await Event.updateOne({ _id: tableTennis._id }, { $set: { confirmedCount: 4 } });

  return {
    participants: users.length,
    staff: [admin.email, manager.email, "demo-poc-ranchi@example.invalid"].length,
    registrations: await Registration.countDocuments({ isDemo: true }),
  };
}
