import mongoose from "mongoose";
import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { FixtureWorkspace } from "@/components/staff/fixture-workspace";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Registration } from "@/models/Registration";
import { Result } from "@/models/Result";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { Venue } from "@/models/Venue";
import { currentUser } from "@/server/current-user";

type Entrant = { id: string; label: string; resultId: string; collegeId: string };
type FixtureRow = {
  _id: mongoose.Types.ObjectId;
  round: number;
  matchNo: number;
  status: string;
  slot?: { start?: Date; venueId?: mongoose.Types.ObjectId };
  sides: { label: string; teamId?: mongoose.Types.ObjectId; registrationId?: mongoose.Types.ObjectId }[];
  score?: { sides?: number[] };
};

export default async function FixturesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!mongoose.isValidObjectId(id) || !user || !can(user, "fixture:edit", { eventId: id })) notFound();
  await connectDb();
  const event = await Event.findById(id).select("title participation").lean<{ title: string; participation: "team" | "solo" }>();
  if (!event) notFound();
  const [fixtures, result, venues] = await Promise.all([
    Fixture.find({ eventId: id }).sort({ round: 1, matchNo: 1 }).lean<FixtureRow[]>(),
    Result.findOne({ eventId: id }).select("placings").lean<{
      placings: { rank: number; teamId?: mongoose.Types.ObjectId; userId?: mongoose.Types.ObjectId; collegeId: mongoose.Types.ObjectId }[];
    }>(),
    Venue.find().select("name").sort({ name: 1 }).lean<{ _id: mongoose.Types.ObjectId; name: string }[]>(),
  ]);
  let entrants: Entrant[];
  if (event.participation === "team") {
    const teams = await Team.find({ eventId: id, status: "confirmed" })
      .select("name collegeId").sort({ name: 1 }).lean<{ _id: mongoose.Types.ObjectId; name: string; collegeId: mongoose.Types.ObjectId }[]>();
    entrants = teams.map((team) => ({
      id: String(team._id), label: team.name, resultId: String(team._id), collegeId: String(team.collegeId),
    }));
  } else {
    const registrations = await Registration.find({ eventId: id, status: "confirmed" })
      .select("userId collegeId").lean<{ _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId; collegeId: mongoose.Types.ObjectId }[]>();
    const users = await User.find({ _id: { $in: registrations.map((registration) => registration.userId) }, deletedAt: { $exists: false } })
      .select("name").lean<{ _id: mongoose.Types.ObjectId; name?: string }[]>();
    const names = new Map(users.map((row) => [String(row._id), row.name]));
    entrants = registrations.map((registration) => ({
      id: String(registration._id),
      label: names.get(String(registration.userId)) ?? "Name unavailable",
      resultId: String(registration.userId),
      collegeId: String(registration.collegeId),
    })).sort((a, b) => a.label.localeCompare(b.label));
  }
  return <FixtureWorkspace
    eventId={id}
    title={event.title}
    participation={event.participation}
    initialEntrants={entrants}
    venues={venues.map((venue) => ({ id: String(venue._id), name: venue.name }))}
    initialPlacings={(result?.placings ?? []).map((placing) => ({
      rank: placing.rank,
      entrantId: String(event.participation === "team" ? placing.teamId : placing.userId),
    }))}
    fixtures={fixtures.map((fixture) => ({
      id: String(fixture._id),
      round: fixture.round,
      matchNo: fixture.matchNo,
      status: fixture.status,
      start: fixture.slot?.start?.toISOString() ?? "",
      venueId: fixture.slot?.venueId ? String(fixture.slot.venueId) : "",
      sides: fixture.sides.map((side) => ({ label: side.label, ready: Boolean(side.teamId || side.registrationId) })),
      scores: fixture.score?.sides ?? [],
    }))}
  />;
}
