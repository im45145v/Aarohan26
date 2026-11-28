import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { getMyRegistrations } from "@/server/my-registrations";
import { getEventBySlug } from "@/server/events";
import { icsDocument, icsEvent } from "@/lib/ics";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const mine = await getMyRegistrations(user.id);
  const items: string[] = [];
  for (const registration of mine.registrations) {
    if (!registration.slug || ["cancelled", "refunded"].includes(registration.status)) continue;
    const event = await getEventBySlug(registration.slug);
    if (!event) continue;
    for (const [index, slot] of event.slots.entries()) {
      items.push(
        icsEvent({
          uid: `${registration.id}-${index}@aarohan26`,
          title: event.title,
          description: `Aarohan26 ${registration.status}`,
          location: slot.venue.name,
          start: new Date(slot.start),
          end: new Date(slot.end),
        }),
      );
    }
  }
  return new NextResponse(icsDocument(items, "Aarohan26 - My schedule"), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="aarohan26-my-schedule.ics"',
    },
  });
}
