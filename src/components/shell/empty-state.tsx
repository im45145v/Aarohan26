import type { LucideIcon } from "lucide-react";
import Image from "next/image";

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <div className="rounded-card relative mb-2 h-36 w-full max-w-sm overflow-hidden">
        <Image
          src="/brand/aarohan-athlete-bw.png"
          alt=""
          fill
          sizes="(max-width: 640px) 90vw, 384px"
          className="object-cover object-[center_38%] grayscale"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-[var(--scrim)]" />
        <div className="relative flex h-full items-center justify-between px-5">
          <span aria-hidden="true" className="font-display text-fg-strong text-[52px] leading-none">
            00
          </span>
          <Icon className="text-fg-strong size-7" aria-hidden="true" />
        </div>
        <div aria-hidden="true" className="ribbon absolute inset-x-0 bottom-0 h-1" />
      </div>
      <p className="text-fg-strong text-base font-bold">{title}</p>
      <p className="text-muted max-w-xs text-sm">{description}</p>
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}
