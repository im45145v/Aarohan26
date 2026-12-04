import { cn } from "@/lib/utils";

/** Placeholder logomark (an "A" peak). Replace with the real brand mark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("bg-court-blue text-on-accent size-8 rounded-full", className)}
    >
      <path fill="currentColor" d="M16 6 25 25h-4.2L16 14.5 11.2 25H7z" />
      <rect x="12" y="20" width="8" height="2.5" rx="1" fill="currentColor" />
    </svg>
  );
}
