import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * Listens to both: TanStack's online manager, which pauses queries and mutations, and the
 * browser's own events, as the manager starts out online and so never says when a page opened
 * without a signal comes online.
 */
function subscribe(onChange: () => void): () => void {
  const stopManager = onlineManager.subscribe(onChange);
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    stopManager();
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function isOnline(): boolean {
  return onlineManager.isOnline() && navigator.onLine;
}

/**
 * Whether the device has a connection: false once the browser or TanStack's online manager says
 * it has none. Offline, the shopping list keeps adding, ticking and editing in its outbox, and every
 * action that needs the server is disabled.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline);
}
