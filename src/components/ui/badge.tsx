import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-tag px-2 py-1 text-[10px] leading-none font-semibold tracking-[0.5px] whitespace-nowrap uppercase",
  {
    variants: {
      variant: {
        default: "bg-tint text-accent-strong",
        live: "bg-live-bg text-live",
        success: "bg-success-bg text-success",
        featured: "bg-featured text-fg-strong",
        offline: "bg-offline-bg text-offline",
        outline: "border border-hairline bg-white text-fg-strong",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
