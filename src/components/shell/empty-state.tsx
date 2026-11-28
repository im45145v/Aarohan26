import type { LucideIcon } from "lucide-react";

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
      <Icon className="text-accent size-7" aria-hidden="true" />
      <p className="text-fg-strong text-base font-bold">{title}</p>
      <p className="text-muted max-w-xs text-sm">{description}</p>
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}
