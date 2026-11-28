"use client";

import { useEffect } from "react";
import { toast } from "sonner";

const UPDATE_TOAST_ID = "sw-update";

/** Shows an "Update" toast when a new service worker is installed and waiting. */
export function PwaUpdater() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let reloading = false;

    const prompt = (worker: ServiceWorker) =>
      toast("A new version is ready", {
        id: UPDATE_TOAST_ID,
        duration: Infinity,
        action: {
          label: "Update",
          onClick: () => worker.postMessage({ type: "SKIP_WAITING" }),
        },
      });

    const watch = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting && navigator.serviceWorker.controller) prompt(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        installing?.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            prompt(installing);
          }
        });
      });
    };

    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    // The service worker is registered by @serwist/next on page load; wait for it.
    navigator.serviceWorker.ready.then(watch).catch(() => {});

    return () =>
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  return null;
}
