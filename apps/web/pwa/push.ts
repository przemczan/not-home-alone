/**
 * The service worker's push decisions (docs/notifications/decisions/0005-web-push.md), kept free of
 * worker APIs so they can be unit-tested; service-worker.ts acts on them. The worker can't import
 * the contracts' code, which would share a chunk with the app, so the paths and the header it needs
 * are constants here, checked against the contracts and the app's API client by push.test.ts. Types
 * are erased, so the payload's fields come from the contracts.
 */

import type { PushPayload as SentPushPayload } from "@nothomealone/contracts";

/** Where a notification without a usable link of its own opens. */
export const FALLBACK_LINK = "/notifications";

/** The brand icon a notification shows, by its file as manifest.ts lists it. */
export const NOTIFICATION_ICON_FILE = "icon-192.png";

/** `GET /api/v1/notifications/push`: the server's VAPID key, which a new subscription needs. */
export const WEB_PUSH_PATH = "/api/v1/notifications/push";

/** `PUT` and `DELETE`: this device's push subscription. */
export const PUSH_SUBSCRIPTION_PATH = "/api/v1/notifications/push/subscription";

/** The header the server asks of every request that changes something, as src/api/client.ts sends it. */
export const REQUEST_HEADER = { name: "X-NHA-Request", value: "1" } as const;

/**
 * The title of a push the worker can't read. The worker has no translations, so it follows the
 * browser's language, in the app's two.
 */
const GENERIC_TITLES = { en: "New notification", pl: "Nowe powiadomienie" } as const;

export function genericTitle(language: string): string {
  return language.toLowerCase().startsWith("pl") ? GENERIC_TITLES.pl : GENERIC_TITLES.en;
}

/**
 * A push as the worker shows it, read from the server's payload
 * (docs/notifications/spec.md#push-payload), whose `namespace` the worker has no use for.
 */
export interface PushPayload {
  /** The notification's id, which a click marks read; null when the payload had none. */
  readonly id: string | null;
  readonly title: string;
  readonly body: string;
  /** A same-origin path of the app. */
  readonly link: string;
  /** Replaces an earlier notification of the same tag. */
  readonly tag: string | null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * The push in `text`, the decrypted payload; a generic one in the browser's `language` when it is
 * missing, isn't JSON or isn't a payload of a version the worker knows. Fields it doesn't know are
 * ignored, and each known one is checked here rather than trusted.
 */
export function parsePushPayload(text: string | null | undefined, language: string): PushPayload {
  const generic: PushPayload = {
    id: null,
    title: genericTitle(language),
    body: "",
    link: FALLBACK_LINK,
    tag: null,
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "");
  } catch {
    return generic;
  }
  if (typeof parsed !== "object" || parsed === null) return generic;
  const fields: ReadonlyMap<string, unknown> = new Map(Object.entries(parsed));
  const field = (key: keyof SentPushPayload): unknown => fields.get(key);
  if (field("v") !== 1) return generic;
  return {
    id: textOf(field("id")),
    title: textOf(field("title")) ?? generic.title,
    body: textOf(field("body")) ?? "",
    link: safeLink(field("link")),
    tag: textOf(field("tag")),
  };
}

/** What a click on the notification needs back. */
export interface NotificationData {
  readonly id: string | null;
  readonly link: string;
}

/** `renotify` isn't in TypeScript's own `NotificationOptions`. */
export interface PushNotificationOptions extends NotificationOptions {
  renotify?: boolean;
}

/**
 * How the worker shows `payload`, with the brand icon at `icon`. A push with a tag replaces the
 * earlier one of that tag and alerts again; a browser refuses `renotify` without a tag.
 */
export function notificationOptions(
  payload: PushPayload,
  icon: string | undefined,
): PushNotificationOptions {
  const data: NotificationData = { id: payload.id, link: payload.link };
  return {
    body: payload.body,
    ...(payload.tag === null ? {} : { tag: payload.tag, renotify: true }),
    ...(icon === undefined ? {} : { icon }),
    data,
  };
}

/**
 * The path the build serves a brand `file` at, among the precached `files`: hashed, as
 * `/assets/icon-192-abc123.png`, or as it is.
 */
export function precachedFile(files: readonly string[], file: string): string | undefined {
  const dot = file.lastIndexOf(".");
  const stem = file.slice(0, dot);
  const extension = file.slice(dot);
  return files.find((path) => {
    const name = path.slice(path.lastIndexOf("/") + 1);
    return (
      name === file ||
      (name.startsWith(`${stem}-`) &&
        name.endsWith(extension) &&
        /^[\w-]+$/.test(name.slice(stem.length + 1, -extension.length)))
    );
  });
}

const parseOrigin = "https://app.invalid";

/**
 * `link` when it is a path of this app, else the notifications page. Only a single leading slash
 * counts, so `//elsewhere.example` and `/\elsewhere.example`, which a browser reads as another
 * site, never lead away.
 */
export function safeLink(link: unknown): string {
  if (typeof link !== "string" || !link.startsWith("/") || link.startsWith("//")) {
    return FALLBACK_LINK;
  }
  // A URL parser drops tabs and line breaks, which could make `/<tab>/elsewhere.example` of it.
  if (link.includes("\\") || /[\t\n\r]/.test(link)) return FALLBACK_LINK;
  try {
    const url = new URL(link, parseOrigin);
    if (url.origin !== parseOrigin) return FALLBACK_LINK;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK_LINK;
  }
}

/** Where a click on a notification leads, from what the notification kept. */
export function clickedNotification(data: unknown): NotificationData {
  const kept = typeof data === "object" && data !== null ? new Map(Object.entries(data)) : null;
  return { id: textOf(kept?.get("id")), link: safeLink(kept?.get("link")) };
}

/** `PUT /api/v1/notifications/:notificationId/read`, which marks one notification read. */
export function markReadPath(notificationId: string): string {
  return `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`;
}

/** What the worker knows of an open window of the app, as `WindowClient` gives it. */
export interface OpenWindow {
  readonly focused: boolean;
  readonly visibilityState: DocumentVisibilityState;
}

/**
 * The open window a click opens its link in: the focused one, else one shown, else any; none when
 * the app isn't open, so the worker opens a new window.
 */
export function windowForClick<Window extends OpenWindow>(
  windows: readonly Window[],
): Window | undefined {
  return (
    windows.find((window) => window.focused) ??
    windows.find((window) => window.visibilityState === "visible") ??
    windows[0]
  );
}

/** The message that asks an open page to open `link` with its router (src/shell/service-worker.ts). */
export interface OpenLinkMessage {
  readonly type: "open-link";
  readonly link: string;
}

export function openLinkMessage(link: string): OpenLinkMessage {
  return { type: "open-link", link };
}

/** The bytes of a base64url text, as the server gives its VAPID public key. */
export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
