import { NextResponse } from "next/server";
import { getEventBySlug } from "@/server/events";
import { icsDocument, icsEvent } from "@/lib/ics";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return NextResponse.json({ error: "Event not found." }, { status: 404 });
  const items = event.slots.map((slot, index) =>
    icsEvent({
      uid: `${event.id}-${index}@aarohan26`,
      title: event.title,
      description: `${event.category} ${event.participation}. ${event.feeLabel}.`,
      location: slot.venue.name,
      start: new Date(slot.start),
      end: new Date(slot.end),
    }),
  );
  return new NextResponse(icsDocument(items, event.title), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}.ics"`,
    },
  });
}
