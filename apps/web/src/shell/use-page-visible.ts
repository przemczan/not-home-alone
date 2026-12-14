import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
  };
}

function isVisible(): boolean {
  return document.visibilityState === "visible";
}

/** Whether the page shows now: false while its tab is in the background or the device locked. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribe, isVisible);
}
