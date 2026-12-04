"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { cn } from "@/lib/utils";

import { NAV_ITEMS, isActive } from "./nav-items";

export function TabBar() {
  const pathname = usePathname();
  // Light up the tapped tab immediately; the marker expires once the route actually changes.
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const pendingHref = tapped && tapped.from === pathname ? tapped.href : null;

  return (
    <nav
      aria-label="Main"
      className="glass rounded-t-sheet fixed inset-x-0 bottom-0 z-40 border-b-0 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[var(--shadow-bar-up)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 pt-2">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pendingHref ? pendingHref === href : isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(pathname, href) ? "page" : undefined}
                onPointerDown={() => setTapped({ href, from: pathname })}
                className={cn(
                  "press rounded-card flex min-h-11 flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs leading-none",
                  active
                    ? "active-ribbon bg-surface text-fg-strong font-bold"
                    : "text-fg font-medium",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
