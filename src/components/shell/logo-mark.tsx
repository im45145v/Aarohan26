import { cn } from "@/lib/utils";
import Image from "next/image";

export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/brand/aarohan-ribbon-mark.png"
      alt=""
      width={107}
      height={160}
      className={cn("h-9 w-auto object-contain", className)}
      priority
    />
  );
}
