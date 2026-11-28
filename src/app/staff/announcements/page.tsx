import { AnnouncementComposer } from "@/components/staff/announcement-composer";
import { can, getEventManagerEventIds } from "@/lib/authz";
import { Event } from "@/models/Event";
import { College } from "@/models/College";
import { currentUser } from "@/server/current-user";
import { notFound } from "next/navigation";
import { Types } from "mongoose";

export const dynamic = "force-dynamic";
export const metadata = { title: "Announcements" };

export default async function StaffAnnouncementsPage() {
  const user = await currentUser();
  if (!user || (!can(user, "announcement:create", { audience: { kind: "all" } }) && !getEventManagerEventIds(user).length)) {
    notFound();
  }
  const [events, colleges] = await Promise.all([
    Event.find(can(user, "announcement:create", { audience: { kind: "all" } })
      ? {}
      : { _id: { $in: getEventManagerEventIds(user) } })
      .select("title")
      .sort({ title: 1 })
      .lean<{ _id: Types.ObjectId; title: string }[]>(),
    can(user, "announcement:create", { audience: { kind: "all" } })
      ? College.find({}).select("name shortName").sort({ name: 1 }).lean<{ _id: Types.ObjectId; name: string; shortName: string }[]>()
      : Promise.resolve([]),
  ]);
  return (
    <section className="mx-auto max-w-[760px]">
      <h2 className="mb-2 text-xl font-bold">Announcements</h2>
      <p className="text-muted mb-4 text-sm">Write what people need to know and what they should do next.</p>
      <AnnouncementComposer
        events={events.map((event) => ({ id: String(event._id), label: event.title }))}
        colleges={colleges.map((college) => ({ id: String(college._id), label: college.shortName || college.name }))}
        isAdmin={can(user, "announcement:create", { audience: { kind: "all" } })}
      />
    </section>
  );
}
