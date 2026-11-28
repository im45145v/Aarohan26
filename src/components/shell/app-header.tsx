"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { LogoMark } from "./logo-mark";
import { NAV_ITEMS, isActive } from "./nav-items";
import { OfflinePill } from "./offline-pill";
import { StarCount } from "./star-count";

/** Glass header on phones; becomes the top nav (logo, links, actions) from 1024px. */
export function AppHeader() {
  const pathname = usePathname();
  const title = NAV_ITEMS.find((i) => isActive(pathname, i.href))?.title ?? "Aarohan26";

  return (
    <header className="glass fixed inset-x-0 top-0 z-40 border-x-0 border-t-0 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-[1312px] items-center justify-between gap-3 px-4 pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] lg:h-[65px] lg:px-8">
        <div className="flex min-w-0 items-center gap-2 lg:w-48">
          <Link href="/" aria-label="Aarohan26 home" className="rounded-full">
            <LogoMark />
          </Link>
          <h1 className="text-fg-strong truncate text-base font-bold tracking-[-0.25px] lg:hidden">
            {title}
          </h1>
          <span className="text-fg-strong hidden text-base font-bold tracking-[-0.25px] lg:inline">
            Aarohan26
          </span>
        </div>

        <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
          {NAV_ITEMS.map(({ href, label }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center border-b-2 px-1 text-sm transition-colors",
                  active
                    ? "border-accent text-accent font-bold"
                    : "text-fg hover:text-accent border-transparent font-medium",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-end gap-2 lg:w-48">
          <OfflinePill />
          <StarCount />
          <Button variant="icon" size="icon" aria-label="Notifications">
            <Bell className="size-4" />
          </Button>
          <Button variant="icon" size="icon" aria-label="Chat">
            <MessageCircle className="size-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
