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
  email: false,
  emailOffered: true,
};
/** Like chat's types: they're never emailed. */
const chatLike: NotificationTypeSetting = {
  type: "chat.message",
  moduleKey: "chat",
  namespace: "chat",
  labelKey: "notifications.roomMessage.settingsLabel",
  inApp: true,
  push: true,
  email: false,
  emailOffered: false,
};
const adminReset: NotificationTypeSetting = {
  type: "admin-reset",
  moduleKey: null,
  namespace: "notifications",
  labelKey: "types.admin-reset",
  inApp: true,
  push: true,
  email: true,
  emailOffered: true,
};
const freeSpaceLow: NotificationTypeSetting = {
  type: "free-space-low",
  moduleKey: null,
  namespace: "notifications",
  labelKey: "types.free-space-low",
  inApp: true,
  push: true,
  email: false,
  emailOffered: true,
};

const initialSettings: NotificationSettings = {
  timeZone: "Europe/Warsaw",
  quietHours: { enabled: false, from: "22:00", to: "07:00" },
  emailAvailability: "available",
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
              entry.type === type.type
                ? { ...entry, ...change, email: change.email ?? entry.email }
                : entry,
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
  it("shows the types in a card per module, the platform's under Account and server", async () => {
    settingsApi();
    renderApp("/account/notifications", [shoppingList]);

    const shopping = await screen.findByRole("list", { name: "Shopping list" });
    const admin = screen.getByRole("list", { name: "Account and server" });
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
    expect(put?.body).toEqual({ inApp: true, push: true, email: false });
  });

  it("shows an Email switch per type, and none where email isn't offered", async () => {
    settingsApi({ types: [adminReset, itemAdded, chatLike] });
    renderApp("/account/notifications", [shoppingList]);

    const admin = await typeRow("Admin reset");
    expect(within(admin).getByRole("switch", { name: "Email" })).toBeChecked();
    expect(within(admin).getByRole("switch", { name: "Email" })).toBeEnabled();
    const added = await typeRow("Add an item");
    expect(within(added).getByRole("switch", { name: "Email" })).not.toBeChecked();
    const chat = await typeRow("New messages in General and family rooms");
    expect(within(chat).queryByRole("switch", { name: "Email" })).toBeNull();
    expect(within(chat).getByText("Email isn't offered for this notification")).toBeInTheDocument();
    expect(screen.queryByText(/Confirm your email address/)).toBeNull();
  });

  it("turns email on with all three values", async () => {
    const calls = settingsApi();
    const { user } = renderApp("/account/notifications", [shoppingList]);
    const email = within(await typeRow("Add an item")).getByRole("switch", { name: "Email" });

    await user.click(email);

    await waitFor(() => {
      expect(email).toBeChecked();
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      inApp: true,
      push: false,
      email: true,
    });
  });

  it("disables email until an address is confirmed, with a link to the profile", async () => {
    settingsApi({ emailAvailability: "no-confirmed-email" });
    const { user, router } = renderApp("/account/notifications", [shoppingList]);

    expect(
      await screen.findByText(/Confirm your email address to get notifications by email\./),
    ).toBeVisible();
    const email = within(await typeRow("Add an item")).getByRole("switch", { name: "Email" });
    expect(email).toBeDisabled();
    expect(
      within(await typeRow("Admin reset")).getByRole("switch", { name: "Email" }),
    ).toBeDisabled();
    // The other columns still work.
    expect(
      within(await typeRow("Add an item")).getByRole("switch", { name: "Push" }),
    ).toBeEnabled();
    await user.click(screen.getByRole("link", { name: "Go to your profile" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/account/profile");
    });
  });

  it("disables email when the server has none set up, naming where to set it up", async () => {
    settingsApi({ emailAvailability: "email-not-set" });
    renderApp("/account/notifications", [shoppingList]);

    expect(
      await screen.findByText(
        "Email isn't set up on this server. An admin can set it up in Settings › Email.",
      ),
    ).toBeVisible();
    expect(
      within(await typeRow("Add an item")).getByRole("switch", { name: "Email" }),
    ).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Go to your profile" })).toBeNull();
  });

  it("explains a refusal of email with the server's reason", async () => {
    settingsApi(
      {},
      {
        [`PUT ${typeUrl("shopping-list.item-added")}`]: () =>
          problem(problemTypes.notificationEmailUnavailable, 409, {
            reasons: ["email-not-set"],
          }),
      },
    );
    const { user } = renderApp("/account/notifications", [shoppingList]);

    await user.click(within(await typeRow("Add an item")).getByRole("switch", { name: "Email" }));

    expect(
      await screen.findByText(
        "Email isn't set up on this server. An admin can set it up in Settings › Email.",
      ),
    ).toBeVisible();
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
