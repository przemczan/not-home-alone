/**
 * The app's service worker: it precaches the public build, so the app opens without a signal.
 * It never caches member data, never answers the API, and the live-updates WebSocket never passes
 * through a service worker at all.
 *
 * How updates arrive: the page registers this file with `updateViaCache: "none"` and checks for a
 * new one on load and whenever the tab is shown again (src/shell/service-worker.ts). A new build
 * has a new precache version, so a new cache name; the new worker fills it, skips waiting, deletes
 * the earlier builds' caches and takes over the open pages. There is no "reload" prompt:
 * navigations go to the network first, so the next one gets the new version anyway.
 *
 * The offline shopping list (docs/live-updates/decisions/0007-shopping-list-offline-queue.md) lives
 * in the page, not here: the page keeps its offline copy of the lists and its outbox of adds, ticks
 * and edits in IndexedDB (src/api/offline/), and sends the outbox itself when the signal returns,
 * as Safari has no Background Sync. API calls pass through this worker untouched (see routes.ts);
 * it never answers /api from a cache.
 *
 * Web push (docs/notifications/decisions/0005-web-push.md): it shows every push, opens a tapped
 * notification's link and marks it read, and subscribes again when the browser renews the
 * subscription. Its decisions are in push.ts.
 */
import { appCacheName, isStaleAppCache, type Precache } from "./app-cache.ts";
import {
  NOTIFICATION_ICON_FILE,
  PUSH_SUBSCRIPTION_PATH,
  REQUEST_HEADER,
  WEB_PUSH_PATH,
  base64UrlToBytes,
  clickedNotification,
  markReadPath,
  notificationOptions,
  openLinkMessage,
  parsePushPayload,
  precachedFile,
  windowForClick,
} from "./push.ts";
import { APP_INDEX, NAVIGATION_TIMEOUT_MS, routeFor } from "./routes.ts";

declare const self: ServiceWorkerGlobalScope;
/** Replaced by the build with this build's precache (vite-plugin.ts). */
declare const NHA_PRECACHE: Precache;

const precache = NHA_PRECACHE;
const appCache = appCacheName(precache.version);
const precached = new Set(precache.files);
const notificationIcon = precachedFile(precache.files, NOTIFICATION_ICON_FILE);

self.addEventListener("install", (event) => {
  event.waitUntil(fillAppCache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(deleteStaleAppCaches().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const route = routeFor(event.request, self.location.origin, precached);
  if (route === "pass-through") return;
  event.respondWith(
    route === "network-first" ? networkFirst(event.request) : cacheFirst(event.request),
  );
});

// No `sync` listener: the page sends its IndexedDB outbox on reconnect, when shown again and when
// its live-updates socket is back. One could be added for browsers with Background Sync, to only
// wake the open pages; the worker itself never sends member data.

self.addEventListener("push", (event) => {
  const payload = parsePushPayload(event.data?.text(), self.navigator.language);
  // Always shown: a browser may revoke the permission of a worker whose push shows nothing.
  event.waitUntil(
    self.registration.showNotification(
      payload.title,
      notificationOptions(payload, notificationIcon),
    ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { id, link } = clickedNotification(event.notification.data);
  event.waitUntil(Promise.all([id === null ? Promise.resolve() : markRead(id), openLink(link)]));
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    subscribeAgain(
      event.newSubscription,
      event.oldSubscription?.options.applicationServerKey ?? null,
    ),
  );
});

/** Sends a request that changes something, as the app's API client does; best effort. */
async function sendChange(path: string, method: "PUT" | "DELETE", body?: unknown): Promise<void> {
  const headers = new Headers({ Accept: "application/json" });
  headers.set(REQUEST_HEADER.name, REQUEST_HEADER.value);
  const init: RequestInit = { method, headers, credentials: "same-origin" };
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(body);
  }
  try {
    await fetch(path, init);
  } catch {
    // Offline: the notification stays unread in the list, where the member can mark it read.
  }
}

function markRead(notificationId: string): Promise<void> {
  return sendChange(markReadPath(notificationId), "PUT");
}

/** Opens `link` in an open window of the app, through its router, or in a new window. */
async function openLink(link: string): Promise<void> {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const chosen = windowForClick(windows);
  if (chosen === undefined) {
    await self.clients.openWindow(link);
    return;
  }
  const focused = await chosen.focus().catch(() => chosen);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a WindowClient's postMessage has none.
  focused.postMessage(openLinkMessage(link));
}

/**
 * Tells the server the subscription the browser renewed, or subscribes again with the expired
 * one's key, or the server's when the browser didn't keep it; best effort, since the page
 * reconciles after the next sign-in.
 */
async function subscribeAgain(
  renewed: PushSubscription | null,
  oldKey: ArrayBuffer | null,
): Promise<void> {
  try {
    let subscription = renewed;
    if (subscription === null) {
      const applicationServerKey = oldKey ?? (await serverKey());
      if (applicationServerKey === null) return;
      subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }
    await sendChange(PUSH_SUBSCRIPTION_PATH, "PUT", subscription.toJSON());
  } catch {
    // Signed out, offline or refused: push stays off until the member turns it on again.
  }
}

async function serverKey(): Promise<Uint8Array<ArrayBuffer> | null> {
  const response = await fetch(WEB_PUSH_PATH, {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
  });
  if (!response.ok) return null;
  const body: unknown = await response.json();
  const key =
    typeof body === "object" && body !== null
      ? new Map(Object.entries(body)).get("vapidPublicKey")
      : undefined;
  return typeof key === "string" ? base64UrlToBytes(key) : null;
}

async function fillAppCache(): Promise<void> {
  const cache = await caches.open(appCache);
  // Past the HTTP cache, so the precache never holds an earlier build's index.html.
  await cache.addAll(precache.files.map((file) => new Request(file, { cache: "reload" })));
}

async function deleteStaleAppCaches(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => isStaleAppCache(name, appCache)).map((name) => caches.delete(name)),
  );
}

async function cacheFirst(request: Request): Promise<Response> {
  const cache = await caches.open(appCache);
  const cached = await cache.match(new URL(request.url).pathname);
  return cached ?? fetch(request);
}

/** The network's answer, unless it fails, errs on the server or is slow: then the cached app. */
async function networkFirst(request: Request): Promise<Response> {
  const network = fetch(request);
  try {
    const response = await withTimeout(network, NAVIGATION_TIMEOUT_MS);
    if (response.status < 500) return response;
  } catch {
    // Offline or too slow: the cached app below.
  }
  const cache = await caches.open(appCache);
  const cached = await cache.match(APP_INDEX);
  // With nothing cached yet, the network's answer is still the best there is, however late.
  return cached ?? network;
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`No answer within ${String(milliseconds)}ms`));
    }, milliseconds);
    promise.then(resolve, reject).finally(() => {
      clearTimeout(timer);
    });
  });
}
