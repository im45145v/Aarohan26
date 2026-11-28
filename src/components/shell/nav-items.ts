import { CalendarDays, House, MapPin, Trophy, User, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  title: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", title: "Aarohan26", icon: House },
  { href: "/events", label: "Events", title: "Events", icon: CalendarDays },
  { href: "/scores", label: "Scores", title: "Scores", icon: Trophy },
  { href: "/map", label: "Map", title: "Map", icon: MapPin },
  { href: "/me", label: "Me", title: "Me", icon: User },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
