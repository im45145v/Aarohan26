"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      // Sit above the fixed tab bar on phones.
      offset={{ bottom: "calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 8px)" }}
      mobileOffset={{ bottom: "calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 8px)" }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-card !border !border-hairline !bg-surface !text-sm !font-medium !text-fg-strong !shadow-float",
          success: "!border-success !bg-success-bg",
          error: "!border-error !bg-live-bg",
          actionButton: "!min-h-11 !rounded-full !bg-court-blue !px-4 !font-bold !text-on-accent",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
