/**
 * Registers the app's service worker (pwa/service-worker.ts), which caches the app so it opens
 * without a signal. Updates: the browser fetches the worker past the HTTP cache
 * (`updateViaCache: "none"`). Registering an unchanged worker URL doesn't check for a new worker,
 * so the page checks on load, and again whenever the tab is shown, since an installed app may stay
 * open for days.
 *
 * The seam for part 6 (docs/live-updates/decisions/0007-shopping-list-offline-queue.md): the
 * shopping list's offline copy and outbox live in this page's IndexedDB, and API calls pass
 * through the worker. Part 6 may wait on serviceWorkerRegistration(), for instance to register an
 * optional Background Sync where the browser has it.
 */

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
