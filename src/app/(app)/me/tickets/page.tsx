import { TicketList } from "@/components/tickets/ticket-list";
import { getServerEnv } from "@/lib/env";

export const metadata = { title: "My tickets" };

export default function MyTicketsPage() {
  const env = getServerEnv();
  return (
    <section className="mx-auto max-w-[720px]">
      <h2 className="mb-1 text-xl font-bold">My tickets</h2>
      <p className="text-muted mb-5 text-sm">Your QR tickets are saved on this device for offline check-in.</p>
      <TicketList timezone={env.FEST_TIMEZONE} />
    </section>
  );
}
