"use client";
import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { CatalogSport, CatalogVenue, EventFilters } from "@/server/events";

const fieldClass = "mt-1 min-h-11 w-full rounded-card border border-input-border bg-surface px-3";
export function Filters({
  filters,
  sports,
  venues,
  mode,
  mockNow,
}: {
  filters: EventFilters;
  sports: CatalogSport[];
  venues: CatalogVenue[];
  mode?: string;
  mockNow?: string;
}) {
  const options = [
    { name: "sport", label: "Sport", values: sports.map((item) => [item.slug, item.name]) },
    {
      name: "category",
      label: "Category",
      values: [
        ["men", "Men"],
        ["women", "Women"],
        ["mixed", "Mixed"],
      ],
    },
    {
      name: "participation",
      label: "Participation",
      values: [
        ["solo", "Solo"],
        ["team", "Team"],
      ],
    },
    {
      name: "price",
      label: "Price",
      values: [
        ["free", "Free"],
        ["paid", "Paid"],
      ],
    },
    { name: "venue", label: "Venue", values: venues.map((item) => [item.slug, item.name]) },
  ] as const;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="secondary" size="sm">
          <SlidersHorizontal /> Filters
        </Button>
      </SheetTrigger>
      <SheetContent className="mx-auto w-full max-w-[720px]">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Find events that suit you.</SheetDescription>
        </SheetHeader>
        <form action="/events" className="space-y-4 overflow-y-auto px-1 pb-2">
          {filters.day && <input type="hidden" name="day" value={filters.day} />}
          {mode && <input type="hidden" name="mode" value={mode} />}
          {mockNow && <input type="hidden" name="mockNow" value={mockNow} />}
          <label className="block font-semibold">
            Search
            <input
              className={fieldClass}
              name="q"
              defaultValue={filters.q}
              maxLength={100}
              placeholder="Search events or sports"
            />
          </label>
          {options.map((option) => (
            <label key={option.name} className="block font-semibold">
              {option.label}
              <select
                className={fieldClass}
                name={option.name}
                defaultValue={filters[option.name] || ""}
              >
                <option value="">All</option>
                {option.values.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              name="open"
              value="1"
              defaultChecked={filters.open === "1"}
            />{" "}
            Open now
          </label>
          <div className="flex gap-2">
            <Button size="sm" type="submit">
              Apply filters
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link href="/events">Reset filters</Link>
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
