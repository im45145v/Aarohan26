"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Share2, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { offlineDb, type LocalStar } from "@/lib/offline-db";

export function EventActions({
  eventId,
  slug,
  title,
}: {
  eventId: string;
  slug: string;
  title: string;
}) {
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    let active = true;
    void offlineDb?.stars.get(`event:${eventId}`).then((star) => {
      if (active) setFollowing(Boolean(star?.following));
    });
    return () => {
      active = false;
    };
  }, [eventId]);

  async function toggle() {
    const next = !following;
    setFollowing(next);
    const star: LocalStar = {
      key: `event:${eventId}`,
      targetType: "event",
      targetId: eventId,
      following: next,
      updatedAt: Date.now(),
    };
    await offlineDb?.stars.put(star);
    window.dispatchEvent(new Event("aarohan26-stars"));
    if (!navigator.onLine) {
      toast("Following saved offline.");
      return;
    }
    try {
      await fetch("/api/stars", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType: "event", targetId: eventId, following: next }),
      });
    } catch {
      toast("Follow is saved locally. Connect to sync.");
    }
  }

  async function share() {
    const url = `${window.location.origin}/events/${slug}`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Event link copied.");
      }
    } catch {
      // The user cancelled sharing or the browser denied clipboard access.
    }
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant={following ? "default" : "secondary"} size="sm" onClick={() => void toggle()}>
        <Star className="size-4" fill={following ? "currentColor" : "none"} />
        {following ? "Following" : "Follow"}
      </Button>
      <Button asChild variant="secondary" size="sm">
        <a href={`/api/ics/event/${slug}`}>
          <CalendarDays className="size-4" /> Add to calendar
        </a>
      </Button>
      <Button variant="secondary" size="sm" onClick={() => void share()}>
        <Share2 className="size-4" /> Share
      </Button>
    </div>
  );
}
