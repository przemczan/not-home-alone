import type { Notification, NotificationPage } from "@nothomealone/contracts";
import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const listUrl = "/api/v1/notifications";
const countUrl = "/api/v1/notifications/unread-count";

const itemsToBuy: Notification = {
  id: "3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  type: "shopping-list.items-added",
  moduleKey: "shopping-list",
  itemId: "list-1",
  namespace: "shopping-list",
  titleKey: "name",
  bodyKey: "lists.openItemCount",
  params: { count: 3 },
  link: "/shopping-list/lists/list-1",
  createdAt: "2026-12-12T09:30:00.000Z",
  readAt: null,
};

const listsReady: Notification = {
  id: "7e8f9a0b-1c2d-4e3f-8a5b-6c7d8e9f0a1b",
  type: "shopping-list.lists-ready",
  moduleKey: "shopping-list",
  itemId: null,
  namespace: "shopping-list",
  titleKey: "lists.title",
  bodyKey: null,
  params: {},
  link: null,
  createdAt: "2026-12-11T18:00:00.000Z",
  readAt: "2026-12-11T19:00:00.000Z",
};

/** The fake server's notifications: the list, the unread count, and marking read. */
function notificationsApi(initial: readonly Notification[], routes: ApiRoutes = {}) {
  let notifications = [...initial];
  const page = (): NotificationPage => ({ notifications, nextCursor: null });
  const unread = () => notifications.filter((notification) => notification.readAt === null);
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [] }),
    [`GET ${listUrl}`]: page,
    [`GET ${countUrl}`]: () => ({ count: unread().length }),
    ...Object.fromEntries(
      initial.map((shown) => [
        `PUT ${listUrl}/${shown.id}/read`,
        () => {
          notifications = notifications.map((notification) =>
            notification.id === shown.id
              ? { ...notification, readAt: notification.readAt ?? "2026-12-12T10:00:00.000Z" }
              : notification,
          );
          return new Response(null, { status: 204 });
        },
      ]),
    ),
    [`PUT ${listUrl}/read`]: () => {
      notifications = notifications.map((notification) => ({
        ...notification,
        readAt: notification.readAt ?? "2026-12-12T10:00:00.000Z",
      }));
      return new Response(null, { status: 204 });
    },
    ...routes,
  });
  return {
    calls,
    deliver: (notification: Notification) => {
      notifications = [notification, ...notifications];
    },
  };
}

/** A moment in December 2026, in this machine's time zone, as an ISO time. */
function at(day: number, hour: number, minute: number): string {
  return new Date(2026, 11, day, hour, minute).toISOString();
}

function rowOf(text: string): HTMLElement {
  const item = screen.getByText(text).closest("li");
  if (item === null) throw new Error(`No notification row for ${text}`);
  return item;
}

describe("the notifications bell", () => {
  it("shows the unread count and says it in its name", async () => {
    notificationsApi([itemsToBuy, listsReady]);
    renderApp("/");

    const bell = await screen.findByRole("link", { name: "Notifications, 1 unread" });
    expect(bell).toHaveAttribute("href", "/notifications");
    expect(within(bell).getByText("1")).toBeVisible();
  });

  it("shows no badge when nothing is unread", async () => {
    notificationsApi([listsReady]);
    renderApp("/");

    const bell = await screen.findByRole("link", { name: "Notifications" });
    expect(bell.textContent).toBe("");
  });

  it("caps the count at 99+", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${countUrl}`]: () => ({ count: 120 }),
    });
    renderApp("/");

    const bell = await screen.findByRole("link", { name: "Notifications, 120 unread" });
    expect(within(bell).getByText("99+")).toBeVisible();
  });

  it("opens the notifications page", async () => {
    notificationsApi([itemsToBuy]);
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "Notifications, 1 unread" }));

    expect(await screen.findByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/notifications");
  });
});

describe("the notifications page", () => {
  it("lists the notifications in the member's language, the unread ones marked", async () => {
    notificationsApi([itemsToBuy, listsReady]);
    renderApp("/notifications");

    await screen.findByText("3 items to buy");
    const unread = rowOf("3 items to buy");
    const unreadMark = within(unread).getByText("Unread:");
    expect(unreadMark).toHaveClass("sr-only");
    // The mark is read out first, then the title, in bold.
    expect(unreadMark.parentElement).toHaveTextContent("Unread: Shopping list");
    expect(within(unread).getByText("Shopping list")).toHaveClass("font-semibold");
    expect(unread.querySelector("time")).toHaveAttribute("datetime", itemsToBuy.createdAt);

    // One about something is a link to it.
    expect(within(unread).getByRole("link")).toHaveAttribute("href", itemsToBuy.link);

    const read = rowOf("Shopping lists");
    expect(within(read).queryByText("Unread:")).toBeNull();
    expect(within(read).getByText("Shopping lists")).not.toHaveClass("font-semibold");
    // With nowhere to go, it is plain text: nothing to click.
    expect(within(read).queryByRole("link")).toBeNull();
    expect(within(read).queryByRole("button")).toBeNull();
  });

  it("says when each came: the time today, yesterday with it, then the day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 12, 12, 0) });
    try {
      notificationsApi([
        { ...itemsToBuy, createdAt: at(12, 10, 42) },
        { ...listsReady, createdAt: at(11, 18, 5) },
        {
          ...listsReady,
          id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
          titleKey: "name",
          createdAt: at(5, 9, 0),
        },
      ]);
      renderApp("/notifications");

      const time = new Intl.DateTimeFormat("en", { timeStyle: "short" });
      const times = (await screen.findAllByRole("time")).map((shown) => shown.textContent);
      expect(times).toEqual([
        time.format(new Date(2026, 11, 12, 10, 42)),
        `Yesterday, ${time.format(new Date(2026, 11, 11, 18, 5))}`,
        new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short" }).format(
          new Date(2026, 11, 5),
        ),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks a chosen notification read and opens what it is about", async () => {
    const { calls } = notificationsApi([itemsToBuy, listsReady]);
    const { user, router } = renderApp("/notifications");

    await user.click(await screen.findByRole("link", { name: /Shopping list/ }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/shopping-list/lists/list-1");
    });
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.path)).toEqual([
      `${listUrl}/${itemsToBuy.id}/read`,
    ]);
  });

  it("shows a notification with nothing to open as plain text, read by Mark all as read", async () => {
    notificationsApi([{ ...itemsToBuy, link: null }]);
    const { user } = renderApp("/notifications");

    await screen.findByText("3 items to buy");
    const row = rowOf("3 items to buy");
    expect(within(row).queryByRole("link")).toBeNull();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(row).getByText("Unread:")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mark all as read" }));

    await vi.waitFor(() => {
      expect(within(rowOf("3 items to buy")).queryByText("Unread:")).toBeNull();
    });
    expect(await screen.findByRole("link", { name: "Notifications" })).toBeVisible();
  });

  it("never leads away from the app, whatever the link", async () => {
    notificationsApi([{ ...itemsToBuy, link: "//elsewhere.example/phish" }]);
    const { user, router } = renderApp("/notifications");

    const link = await screen.findByRole("link", { name: /Shopping list/ });
    expect(link).toHaveAttribute("href", "/");
    await user.click(link);

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  it("marks all as read up to the newest shown, then hides the action", async () => {
    const { calls } = notificationsApi([itemsToBuy, listsReady]);
    const { user } = renderApp("/notifications");

    await user.click(await screen.findByRole("button", { name: "Mark all as read" }));

    await vi.waitFor(() => {
      expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
    });
    const markAll = calls.filter((call) => call.method === "PUT");
    expect(markAll.map((call) => [call.path, call.body])).toEqual([
      [`${listUrl}/read`, { until: itemsToBuy.createdAt }],
    ]);
    expect(screen.queryByText("Unread:")).toBeNull();
    expect(await screen.findByRole("link", { name: "Notifications" })).toBeVisible();
  });

  it("offers no mark all as read when nothing is unread", async () => {
    notificationsApi([listsReady]);
    renderApp("/notifications");

    await screen.findByText("Shopping lists");
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });

  it("loads older notifications a page at a time", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${countUrl}`]: () => ({ count: 1 }),
      [`GET ${listUrl}`]: (call): NotificationPage =>
        call.query.get("cursor") === "older"
          ? { notifications: [listsReady], nextCursor: null }
          : { notifications: [itemsToBuy], nextCursor: "older" },
    });
    const { user } = renderApp("/notifications");

    await user.click(await screen.findByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Shopping lists")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(calls.some((call) => call.query.get("cursor") === "older")).toBe(true);
  });

  it("says when there are none yet", async () => {
    notificationsApi([]);
    renderApp("/notifications");

    expect(await screen.findByText("No notifications yet")).toBeVisible();
    expect(
      screen.getByText("When something needs your attention, it shows up here."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });

  it("says when they can't be loaded", async () => {
    let failing = true;
    notificationsApi([itemsToBuy], {
      [`GET ${listUrl}`]: (): NotificationPage | Response =>
        failing
          ? problem("/problems/internal", 500)
          : { notifications: [itemsToBuy], nextCursor: null },
    });
    const { user } = renderApp("/notifications");

    expect(await screen.findByText("The notifications couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("3 items to buy")).toBeVisible();
  });

  it("shows skeletons while the notifications load", async () => {
    notificationsApi([], { [`GET ${listUrl}`]: () => new Promise<never>(() => undefined) });
    renderApp("/notifications");

    expect(await screen.findByRole("status", { name: "Loading the notifications" })).toBeVisible();
  });

  it("still opens what a notification is about when it can't be marked read", async () => {
    notificationsApi([itemsToBuy], {
      [`PUT ${listUrl}/${itemsToBuy.id}/read`]: () => problem("/problems/internal", 500),
    });
    const { user, router } = renderApp("/notifications");

    await user.click(await screen.findByRole("link", { name: /Shopping list/ }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/shopping-list/lists/list-1");
    });
  });

  it("refetches the list and the count when the server says they changed", async () => {
    let callbacks: LiveUpdatesCallbacks | undefined;
    const createClient: LiveUpdatesClientFactory = (given) => {
      callbacks = given;
      return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
    };
    const { deliver } = notificationsApi([listsReady]);
    renderApp("/notifications", [], createClient);
    await screen.findByText("Shopping lists");
    expect(await screen.findByRole("link", { name: "Notifications" })).toBeVisible();

    deliver(itemsToBuy);
    act(() => {
      callbacks?.onEvent({
        type: "notifications-changed",
        occurredAt: "2026-12-12T09:30:01.000Z",
        sequence: 9,
      });
    });

    expect(await screen.findByText("3 items to buy")).toBeVisible();
    expect(await screen.findByRole("link", { name: "Notifications, 1 unread" })).toBeVisible();
  });
});
