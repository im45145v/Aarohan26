import { notFound } from "next/navigation";
import { currentUser } from "@/server/current-user";
import { listCollegeSchedule } from "@/server/staff";

export default async function CollegeSchedulePage() {
  const user = await currentUser();
  if (!user) notFound();
  const schedule = await listCollegeSchedule(user);
  return (
    <section>
      <h2 className="text-xl font-bold">College schedule</h2>
      <p className="text-muted mt-1 text-sm">Confirmed participants from your college only. Times are displayed in Asia/Kolkata.</p>
      {schedule.length === 0 && <p className="text-muted mt-4 text-sm">Confirmed event slots will appear here.</p>}
      <ol className="mt-4 space-y-3">
        {schedule.map((slot, index) => (
          <li key={`${slot.event}-${slot.start}-${index}`} className="rounded-card bg-surface border-hairline border p-4">
            <h3 className="font-bold">{slot.event}</h3>
            <p className="text-muted mt-1 text-sm">
              {new Date(slot.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} – {new Date(slot.end).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
            </p>
            <p className="mt-1 text-sm">{slot.venue}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
