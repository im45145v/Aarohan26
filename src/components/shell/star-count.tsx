"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import { offlineDb } from "@/lib/offline-db";

export function StarCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void offlineDb?.stars
        .filter((star) => star.following)
        .count()
        .then((value) => {
          if (active) setCount(value);
        });
    refresh();
    window.addEventListener("aarohan26-stars", refresh);
    return () => {
      active = false;
      window.removeEventListener("aarohan26-stars", refresh);
    };
  }, []);
  return (
    <Link
      href="/events?following=1"
      aria-label={`${count} followed events`}
      className="relative flex size-11 items-center justify-center rounded-full"
    >
      <Star className="size-4" />
      {count > 0 && (
        <span className="rounded-pill bg-court-blue text-on-accent absolute -top-0 -right-0 px-1 text-[10px] font-semibold tabular-nums">
          {count}
        </span>
      )}
    </Link>
  );
}
