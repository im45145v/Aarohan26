import { Scanner } from "@/components/checkin/scanner";
import { currentUser } from "@/server/current-user";
import { findAllowedScanEvents } from "@/server/checkin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check-in scanner" };

export default async function ScanPage() {
  const user = await currentUser();
  if (!user) return <p>Sign in to scan tickets.</p>;
  const events = await findAllowedScanEvents(user);
  return (
    <section className="mx-auto max-w-[760px]">
      <h2 className="mb-1 text-xl font-bold">Check-in scanner</h2>
      <p className="text-muted mb-4 text-sm">Volunteer mode is limited to the events assigned to you.</p>
      <Scanner userId={user.id} events={events} />
    </section>
  );
}
