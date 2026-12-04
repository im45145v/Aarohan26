import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "press inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap outline-none disabled:pointer-events-none disabled:bg-accent-soft disabled:text-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 motion-safe:hover:scale-[1.03] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-court-blue text-on-accent hover:bg-court-blue-hover",
        secondary: "border border-hairline bg-surface text-fg-strong hover:bg-tint",
        ghost: "text-accent hover:bg-accent-wash",
        icon: "border border-hairline bg-surface text-fg-strong shadow-float hover:bg-accent-soft",
      },
      size: {
        default: "min-h-11 px-8 py-3.5 text-base",
        sm: "min-h-11 px-5 py-2 text-sm",
        icon: "size-11 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
