"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const STORAGE_KEY = "aarohan26:install-nudge-dismissed";
const DISMISS_EVENT = "aarohan26:install-nudge";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(DISMISS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(DISMISS_EVENT, callback);
  };
}

// "show" only when the app is running in a browser tab and the card was never dismissed.
function getSnapshot(): "show" | "hide" {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(STORAGE_KEY) === "1";
  } catch {}
  return standalone || dismissed ? "hide" : "show";
}

export function InstallNudge() {
  const visibility = useSyncExternalStore(subscribe, getSnapshot, () => "hide" as const);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (visibility === "hide") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {}
    window.dispatchEvent(new Event(DISMISS_EVENT));
  };

  return (
    <section
      aria-label="Install the app"
      className="rounded-hero border-hairline bg-tint relative border p-4 pr-14"
    >
      <div className="flex items-start gap-3">
        <Download className="text-accent mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-fg-strong text-sm font-bold">Add Aarohan26 to your home screen</p>
          <p className="text-muted mt-0.5 text-xs">
            Opens faster and keeps your schedule handy when the signal is weak.
          </p>
          {promptEvent ? (
            <Button
              size="sm"
              className="mt-3"
              onClick={async () => {
                await promptEvent.prompt();
                setPromptEvent(null);
              }}
            >
              Install app
            </Button>
          ) : (
            <p className="text-fg mt-2 text-xs">
              Use your browser menu, then choose &ldquo;Add to Home Screen&rdquo;.
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="text-fg hover:bg-accent-soft focus-visible:ring-accent absolute top-1 right-1 inline-flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-2"
      >
        <X className="size-4" />
      </button>
    </section>
  );
}
