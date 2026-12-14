/**
 * Registers the app's service worker (pwa/service-worker.ts), which caches the app so it opens
 * without a signal. Updates: the browser fetches the worker past the HTTP cache
 * (`updateViaCache: "none"`). Registering an unchanged worker URL doesn't check for a new worker,
 * so the page checks on load, and again whenever the tab is shown, since an installed app may stay
 * open for days.
 *
 * The worker only makes the app open without a signal. The shopping list's offline copy and
 * outbox (docs/live-updates/decisions/0007-shopping-list-offline-queue.md) live in this page's
 * IndexedDB (src/api/offline/), which the page restores before its first render and sends from
 * itself; API calls pass through the worker. An optional Background Sync, where the browser has
 * it, could wait on serviceWorkerRegistration() to register.
 *
 * A tapped push notification asks an open page to open its link (pwa/push.ts); the page does it
 * with its router, see routeLinksFromServiceWorker().
 */
import { safeNextPath } from "./safe-path.ts";

export const SERVICE_WORKER_URL = "/service-worker.js";

let registration: Promise<ServiceWorkerRegistration> | undefined;

/** Registers the worker once per page and keeps it up to date; answers the registration. */
export function registerServiceWorker(
  container: ServiceWorkerContainer = navigator.serviceWorker,
): Promise<ServiceWorkerRegistration> {
  registration ??= container
    .register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" })
    .then((registered) => {
      checkForUpdate(registered);
      checkForUpdatesWhenShown(registered);
      return registered;
    });
  return registration;
}

/** The worker's registration once registerServiceWorker() was called; undefined before, as in dev. */
export function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> | undefined {
  return registration;
}

function checkForUpdatesWhenShown(registered: ServiceWorkerRegistration): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForUpdate(registered);
  });
}

function checkForUpdate(registered: ServiceWorkerRegistration): void {
  // Offline, the check fails; the next load or the next time the tab is shown tries again.
  registered.update().catch(() => undefined);
}

/**
 * Opens the link a tapped push notification asks for, `{ type: "open-link", link }`, with `open`,
 * the router's navigation. Only a path of this app is followed. Answers the function that stops.
 */
export function routeLinksFromServiceWorker(
  open: (path: string) => void,
  container: ServiceWorkerContainer = navigator.serviceWorker,
): () => void {
  const listener = (event: MessageEvent<unknown>) => {
    const link = openLinkOf(event.data);
    if (link !== undefined) open(link);
  };
  container.addEventListener("message", listener);
  return () => {
    container.removeEventListener("message", listener);
  };
}

function openLinkOf(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const message = new Map(Object.entries(data));
  const link = message.get("link");
  if (message.get("type") !== "open-link" || typeof link !== "string") return undefined;
  const path = safeNextPath(link);
  // safeNextPath answers the home page for a link it refuses; a refused link opens nothing.
  return path === "/" && link !== "/" ? undefined : path;
}
