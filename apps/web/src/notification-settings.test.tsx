import {
  notificationTypeSettingChangeSchema,
  problemTypes,
  quietHoursSchema,
  type NotificationSettings,
  type NotificationTypeSetting,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSurface } from "./shell/surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const settingsUrl = "/api/v1/account/notification-settings";
const quietHoursUrl = `${settingsUrl}/quiet-hours`;
const typeUrl = (type: string) => `${settingsUrl}/types/${type}`;

const shoppingList: WebSurface = {
  key: "shopping-list",
  navLabelKey: "shopping-list:name",
  navIcon: "shopping-cart",
  routes: () => [],
};

const itemAdded: NotificationTypeSetting = {
  type: "shopping-list.item-added",
  moduleKey: "shopping-list",
  namespace: "shopping-list",
  labelKey: "list.addItem",
  inApp: true,
  push: false,
};
const adminReset: NotificationTypeSetting = {
  type: "admin-reset",
  moduleKey: null,
  namespace: "notifications",
  labelKey: "types.admin-reset",
  inApp: true,
  push: true,
};
const freeSpaceLow: NotificationTypeSetting = {
  type: "free-space-low",
  moduleKey: null,
  namespace: "notifications",
  labelKey: "types.free-space-low",
  inApp: true,
  push: true,
};

const initialSettings: NotificationSettings = {
  timeZone: "Europe/Warsaw",
  quietHours: { enabled: false, from: "22:00", to: "07:00" },
  types: [adminReset, itemAdded, freeSpaceLow],
};

/** The fake server's settings for the member, which every PUT changes and answers whole. */
function settingsApi(start: Partial<NotificationSettings> = {}, routes: ApiRoutes = {}) {
  let settings: NotificationSettings = { ...initialSettings, ...start };
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [] }),
    "GET /api/v1/notifications/push": () => ({
      vapidPublicKey: "BAECAw",
      sharedDevice: false,
      subscription: null,
    }),
    [`GET ${settingsUrl}`]: () => settings,
    [`PUT ${quietHoursUrl}`]: (call) => {
      const quietHours = quietHoursSchema.parse(call.body);
      if (quietHours.from === quietHours.to) return problem(problemTypes.validationFailed, 400);
      settings = { ...settings, quietHours };
      return settings;
    },
    ...Object.fromEntries(
      settings.types.map((type) => [
        `PUT ${typeUrl(type.type)}`,
        (call: { body: unknown }) => {
          const change = notificationTypeSettingChangeSchema.parse(call.body);
          settings = {
            ...settings,
            types: settings.types.map((entry) =>
              entry.type === type.type ? { ...entry, ...change } : entry,
            ),
          };
          return settings;
        },
      ]),
    ),
    ...routes,
  });
}

/** The row of a type: its switches, grouped under its name. */
async function typeRow(name: string): Promise<HTMLElement> {
  return screen.findByRole("group", { name });
}

describe("Account › Notifications › settings", () => {
  it("shows the types in a card per module, the platform's under Admin alerts", async () => {
    settingsApi();
    renderApp("/account/notifications", [shoppingList]);

    const shopping = await screen.findByRole("list", { name: "Shopping list" });
    const admin = screen.getByRole("list", { name: "Admin alerts" });
    expect(within(shopping).getByRole("group", { name: "Add an item" })).toBeVisible();
    expect(within(admin).getByRole("group", { name: "Admin reset" })).toBeVisible();
    expect(within(admin).getByRole("group", { name: "Free space running low" })).toBeVisible();
    expect(within(admin).queryByRole("group", { name: "Add an item" })).toBeNull();

    const row = within(shopping).getByRole("group", { name: "Add an item" });
    expect(within(row).getByRole("switch", { name: "In the app" })).toBeChecked();
    expect(within(row).getByRole("switch", { name: "Push" })).not.toBeChecked();
    // Settings belong to the member: push is chosen here even where this device can't push.
    expect(within(row).getByRole("switch", { name: "Push" })).toBeEnabled();
  });

  it("says so when there are no types", async () => {
    settingsApi({ types: [] });
    renderApp("/account/notifications");

    expect(await screen.findByText("There are no notifications to set up yet.")).toBeVisible();
  });

  it("saves a switch at once and shows the server's answer", async () => {
    const calls = settingsApi();
    const { user } = renderApp("/account/notifications", [shoppingList]);
    const push = within(await typeRow("Add an item")).getByRole("switch", { name: "Push" });

    await user.click(push);

    await waitFor(() => {
      expect(push).toBeChecked();
    });
    const put = calls.find((call) => call.method === "PUT");
    expect(put?.path).toBe(typeUrl("shopping-list.item-added"));
    expect(put?.body).toEqual({ inApp: true, push: true });
  });

  it("turns quiet hours on with the offered times, then saves new ones", async () => {
    const calls = settingsApi();
    const { user } = renderApp("/account/notifications", [shoppingList]);
    const toggle = await screen.findByRole("switch", { name: "Quiet hours" });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText("From")).toBeNull();

    await user.click(toggle);

    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      enabled: true,
      from: "22:00",
      to: "07:00",
    });
    const to = screen.getByLabelText("To");
    expect(screen.getByLabelText("From")).toHaveValue("22:00");
    await user.clear(to);
    await user.type(to, "06:30");
    await user.click(screen.getByRole("button", { name: "Save quiet hours" }));

    expect(await screen.findByText("Quiet hours saved.")).toBeVisible();
    expect(calls.filter((call) => call.path === quietHoursUrl).at(-1)?.body).toEqual({
      enabled: true,
      from: "22:00",
      to: "06:30",
    });
  });

  it("refuses the same time for From and To at the field", async () => {
    const calls = settingsApi({ quietHours: { enabled: true, from: "22:00", to: "07:00" } });
    const { user } = renderApp("/account/notifications", [shoppingList]);
    const to = await screen.findByLabelText("To");

    await user.clear(to);
    await user.type(to, "22:00");
    await user.click(screen.getByRole("button", { name: "Save quiet hours" }));

    expect(await screen.findByText("From and To can't be the same time.")).toBeVisible();
    expect(screen.getByLabelText("To")).toHaveAttribute("aria-invalid", "true");
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("shows the server's refusal of the times at the field too", async () => {
    settingsApi(
      { quietHours: { enabled: true, from: "22:00", to: "07:00" } },
      { [`PUT ${quietHoursUrl}`]: () => problem(problemTypes.validationFailed, 400) },
    );
    const { user } = renderApp("/account/notifications", [shoppingList]);
    const to = await screen.findByLabelText("To");

    await user.clear(to);
    await user.type(to, "06:00");
    await user.click(screen.getByRole("button", { name: "Save quiet hours" }));

    expect(await screen.findByText("From and To can't be the same time.")).toBeVisible();
  });

  it("says quiet hours follow the member's time zone, set on the profile", async () => {
    settingsApi({ timeZone: "America/New_York" });
    const { user, router } = renderApp("/account/notifications", [shoppingList]);

    expect(await screen.findByText(/In your time zone \(America\/New York\)/)).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Change it on your profile" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/account/profile");
    });
  });
});
