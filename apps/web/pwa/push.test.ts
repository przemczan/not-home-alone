import {
  notificationsRoutes,
  pushPayloadSchema,
  webPushRoutes,
  type PushPayload,
} from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { requestHeader } from "../src/api/client.ts";
import { manifestIcons } from "./manifest.ts";
import {
  FALLBACK_LINK,
  NOTIFICATION_ICON_FILE,
  PUSH_SUBSCRIPTION_PATH,
  REQUEST_HEADER,
  WEB_PUSH_PATH,
  base64UrlToBytes,
  clickedNotification,
  markReadPath,
  notificationOptions,
  parsePushPayload,
  precachedFile,
  safeLink,
  windowForClick,
  type OpenWindow,
} from "./push.ts";

/** A payload as the server sends it, checked against the contract. */
const payload: PushPayload = pushPayloadSchema.parse({
  v: 1,
  id: "3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  namespace: "shopping-list",
  title: "Milk",
  body: "3 items to buy",
  link: "/shopping-list/lists/list-1",
  tag: "shopping-list:list-1",
});

describe("parsePushPayload", () => {
  const shown = {
    id: payload.id,
    title: "Milk",
    body: "3 items to buy",
    link: "/shopping-list/lists/list-1",
    tag: "shopping-list:list-1",
  };

  it("reads the server's payload", () => {
    expect(parsePushPayload(JSON.stringify(payload), "en-GB")).toEqual(shown);
  });

  it("ignores a field it doesn't know, as a later server may add one", () => {
    expect(parsePushPayload(JSON.stringify({ ...payload, sound: "chime" }), "en-GB")).toEqual(
      shown,
    );
  });

  it("keeps an empty body empty and sends an unsafe link to the notifications page", () => {
    const parsed = parsePushPayload(
      JSON.stringify({ ...payload, body: "", link: "https://elsewhere.example/" }),
      "en",
    );
    expect(parsed.body).toBe("");
    expect(parsed.link).toBe(FALLBACK_LINK);
  });

  it.each([
    ["no payload", undefined],
    ["text that isn't JSON", "Milk"],
    ["JSON that isn't an object", "42"],
    ["another version", JSON.stringify({ ...payload, v: 2 })],
  ])("shows a generic notification for %s", (_case, text) => {
    expect(parsePushPayload(text, "en-US")).toEqual({
      id: null,
      title: "New notification",
      body: "",
      link: "/notifications",
      tag: null,
    });
  });

  it("gives the generic title in Polish to a Polish browser", () => {
    expect(parsePushPayload(null, "pl-PL").title).toBe("Nowe powiadomienie");
  });

  it("falls back to the generic title for a payload without one", () => {
    expect(parsePushPayload(JSON.stringify({ ...payload, title: "" }), "en").title).toBe(
      "New notification",
    );
  });
});

describe("notificationOptions", () => {
  it("replaces the earlier notification of its tag, alerting again, and keeps the id and link", () => {
    const parsed = parsePushPayload(JSON.stringify(payload), "en");
    expect(notificationOptions(parsed, "/assets/icon-192-abc123.png")).toEqual({
      body: "3 items to buy",
      tag: "shopping-list:list-1",
      renotify: true,
      icon: "/assets/icon-192-abc123.png",
      data: { id: payload.id, link: "/shopping-list/lists/list-1" },
    });
  });

  it("leaves renotify out without a tag, which a browser refuses", () => {
    const options = notificationOptions(parsePushPayload(undefined, "en"), undefined);
    expect(options).toEqual({ body: "", data: { id: null, link: "/notifications" } });
  });
});

describe("precachedFile", () => {
  it("finds the brand icon the manifest lists among the build's hashed files", () => {
    expect(manifestIcons.map((icon) => icon.file)).toContain(NOTIFICATION_ICON_FILE);
    const files = ["/assets/icon-512-def456.png", "/assets/icon-192-aB_c-12.png", "/index.html"];
    expect(precachedFile(files, NOTIFICATION_ICON_FILE)).toBe("/assets/icon-192-aB_c-12.png");
    expect(precachedFile(["/icon-192.png"], NOTIFICATION_ICON_FILE)).toBe("/icon-192.png");
    expect(precachedFile(["/assets/icon-1920-x.png"], NOTIFICATION_ICON_FILE)).toBeUndefined();
  });
});

describe("safeLink", () => {
  it.each(["/", "/notifications", "/shopping-list/lists/1?item=2#top"])("keeps %s", (link) => {
    expect(safeLink(link)).toBe(link);
  });

  it.each([
    "//elsewhere.example/",
    "/\\elsewhere.example/",
    "/\t/elsewhere.example/",
    "https://elsewhere.example/",
    "javascript:alert(1)",
    "shopping-list",
    "",
    42,
    null,
    undefined,
  ])("sends %j to the notifications page", (link) => {
    expect(safeLink(link)).toBe("/notifications");
  });
});

describe("a click on a notification", () => {
  it("marks it read at the contract's path", () => {
    const id = "3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
    expect(markReadPath(id)).toBe(
      notificationsRoutes.markNotificationRead.path.replace(":notificationId", id),
    );
    expect(notificationsRoutes.markNotificationRead.method).toBe("put");
  });

  it("reads what the notification kept, and never leads away", () => {
    expect(clickedNotification({ id: "n-1", link: "/members" })).toEqual({
      id: "n-1",
      link: "/members",
    });
    expect(clickedNotification({ link: "//elsewhere.example" })).toEqual({
      id: null,
      link: "/notifications",
    });
    expect(clickedNotification(null)).toEqual({ id: null, link: "/notifications" });
  });

  it("opens its link in the focused window, else a shown one, else any", () => {
    const hidden: OpenWindow = { focused: false, visibilityState: "hidden" };
    const shown: OpenWindow = { focused: false, visibilityState: "visible" };
    const focused: OpenWindow = { focused: true, visibilityState: "visible" };
    expect(windowForClick([hidden, shown, focused])).toBe(focused);
    expect(windowForClick([hidden, shown])).toBe(shown);
    expect(windowForClick([hidden])).toBe(hidden);
    expect(windowForClick([])).toBeUndefined();
  });
});

describe("the worker's requests", () => {
  it("use the contract's paths and the header the app's API client sends", () => {
    expect(WEB_PUSH_PATH).toBe(webPushRoutes.getWebPush.path);
    expect(PUSH_SUBSCRIPTION_PATH).toBe(webPushRoutes.putPushSubscription.path);
    expect(REQUEST_HEADER).toEqual(requestHeader);
  });

  it("decode the server's base64url key", () => {
    expect([...base64UrlToBytes("AQL-_w")]).toEqual([1, 2, 254, 255]);
  });
});
