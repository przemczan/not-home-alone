import {
  locationControlSchema,
  problemTypes,
  setConnectionsChoiceSchema,
  type ConnectionsChoice,
  type HistoryDays,
  type LocationSharing,
  type Member,
  type MemberPermissions,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSurface } from "./shell/surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const anna: Member = {
  id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
  username: "anna",
  displayName: "Anna",
  role: "parent",
  isAdmin: true,
  state: "active",
  colour: "red",
  customColour: null,
  avatarUrl: null,
  birthday: null,
};
const piotr: Member = {
  id: "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f",
  username: "piotr",
  displayName: "Piotr",
  role: "parent",
  isAdmin: false,
  state: "active",
  colour: "yellow",
  customColour: null,
  avatarUrl: null,
  birthday: null,
};
const ola: Member = {
  id: "2d8b6f3a-4e5c-4d7e-8f1a-2b3c4d5e6f7a",
  username: "ola",
  displayName: "Ola",
  role: "child",
  isAdmin: false,
  state: "active",
  colour: "blue",
  customColour: null,
  avatarUrl: null,
  birthday: null,
};

const asAnna = () => signedInAs({ id: anna.id, displayName: "Anna", isAdmin: true });
const asPiotr = () =>
  signedInAs({ id: piotr.id, username: "piotr", displayName: "Piotr", isAdmin: false });
const asOla = () =>
  signedInAs({ id: ola.id, username: "ola", displayName: "Ola", role: "child", isAdmin: false });

const shoppingList: WebSurface = {
  key: "shopping-list",
  navLabelKey: "shopping-list:name",
  navIcon: "shopping-cart",
  routes: () => [],
};

/** Ola's: the shopping list at her role's default, and a module with no web surface set to none. */
const olaPermissions: MemberPermissions = {
  permissions: [
    { key: "shopping-list", permission: "edit", roleDefault: "edit", overridden: false },
    { key: "calendar", permission: "none", roleDefault: "view", overridden: true },
  ],
};

const permissionsUrl = (member: Member) => `/api/v1/members/${member.id}/permissions`;

/** The member's page on its Permissions tab. */
const permissionsTab = (member: Member) => `/members/${member.id}?tab=permissions`;

function familyApi(routes: ApiRoutes = {}) {
  return stubApi({
    "GET /api/v1/session": asPiotr,
    "GET /api/v1/members": () => ({ members: [anna, piotr, ola] }),
    "GET /api/v1/modules": () => ({ modules: [] }),
    ...Object.fromEntries(
      [anna, piotr, ola].map((member) => [
        `GET /api/v1/members/${member.id}/profile`,
        () => ({ ...member, email: null, language: null, timeZone: null }),
      ]),
    ),
    [`GET ${permissionsUrl(ola)}`]: () => olaPermissions,
    [`GET ${permissionsUrl(piotr)}`]: () => ({ permissions: [] }),
    ...routes,
  });
}

/** A module's row in the Permissions section, by the module's name. */
async function moduleRow(name: string) {
  return within(await screen.findByRole("group", { name }));
}

describe("a member's permissions", () => {
  it("shows a Parent each of a Child's modules with its role default, marking one that differs", async () => {
    familyApi();
    renderApp(permissionsTab(ola), [shoppingList]);

    expect(await screen.findByRole("tab", { name: "Permissions" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByRole("heading", { name: "Permissions", level: 3 })).toBeVisible();
    const shopping = await moduleRow("Shopping list");
    const choice = shopping.getByRole("radiogroup", { name: "Shopping list" });
    expect(within(choice).getByRole("radio", { name: "Edit" })).toBeChecked();
    expect(choice).toHaveAccessibleDescription("Role default: Edit");
    expect(shopping.queryByText("Differs from default")).toBeNull();
    expect(shopping.queryByRole("button", { name: "Reset to default" })).toBeNull();

    // A module with no web surface goes by its key.
    const calendar = await moduleRow("calendar");
    expect(calendar.getByRole("radio", { name: "None" })).toBeChecked();
    expect(calendar.getByText("Role default: View")).toBeVisible();
    expect(calendar.getByText("Differs from default")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save permissions" })).toBeDisabled();
    expect(screen.queryByText(/not saved/)).toBeNull();
  });

  it.each([
    { viewer: "a Child", session: asOla },
    { viewer: "a Parent who isn't an admin, for a Parent", session: asPiotr },
  ])("is hidden from $viewer, and never asked for", async ({ session }) => {
    const calls = familyApi({ "GET /api/v1/session": session });
    renderApp(permissionsTab(anna), [shoppingList]);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "Permissions" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Permissions" })).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/permissions"))).toBe(false);
  });

  it("shows an admin a Parent's permissions, but nobody their own", async () => {
    familyApi({ "GET /api/v1/session": asAnna });
    const { router } = renderApp(permissionsTab(piotr), [shoppingList]);
    expect(await screen.findByRole("heading", { name: "Permissions", level: 3 })).toBeVisible();
    expect(await screen.findByText("There are no modules yet.")).toBeVisible();

    await router.navigate({ href: permissionsTab(anna) });
    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "Permissions" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Permissions" })).toBeNull();
  });

  it("resets a module to its role default, then saves it", async () => {
    const calls = familyApi({
      [`PUT ${permissionsUrl(ola)}`]: () => ({
        permissions: [
          olaPermissions.permissions[0],
          { key: "calendar", permission: "view", roleDefault: "view", overridden: false },
        ],
      }),
    });
    const { user } = renderApp(permissionsTab(ola), [shoppingList]);

    const calendar = await moduleRow("calendar");
    await user.click(calendar.getByRole("button", { name: "Reset to default" }));
    expect(calendar.getByRole("radio", { name: "View" })).toBeChecked();
    expect(calendar.getByRole("radio", { name: "View" })).toHaveFocus();
    expect(calendar.queryByText("Differs from default")).toBeNull();
    expect(screen.getByText("1 change not saved")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save permissions" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Saved the permissions.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { permissions: { calendar: "view" } },
    ]);
    expect(screen.getByRole("button", { name: "Save permissions" })).toBeDisabled();
  });

  it("saves only the modules that changed, in one request", async () => {
    const calls = familyApi({
      [`PUT ${permissionsUrl(ola)}`]: () => ({
        permissions: [
          { key: "shopping-list", permission: "view", roleDefault: "edit", overridden: true },
          olaPermissions.permissions[1],
        ],
      }),
    });
    const { user } = renderApp(permissionsTab(ola), [shoppingList]);

    const shopping = await moduleRow("Shopping list");
    const calendar = await moduleRow("calendar");
    await user.click(shopping.getByRole("radio", { name: "View" }));
    expect(shopping.getByText("Differs from default")).toBeVisible();
    await user.click(calendar.getByRole("radio", { name: "Edit" }));
    expect(screen.getByText("2 changes not saved")).toBeVisible();
    // Changed, then back as it was: not sent.
    await user.click(calendar.getByRole("radio", { name: "None" }));
    expect(screen.getByText("1 change not saved")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save permissions" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save permissions" })).toBeDisabled();
    });
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { permissions: { "shopping-list": "view" } },
    ]);
    expect(shopping.getByRole("radio", { name: "View" })).toBeChecked();
  });

  it("says why a save was refused, and keeps the changes", async () => {
    familyApi({ [`PUT ${permissionsUrl(ola)}`]: () => problem(problemTypes.forbidden, 403) });
    const { user } = renderApp(permissionsTab(ola), [shoppingList]);

    const shopping = await moduleRow("Shopping list");
    await user.click(shopping.getByRole("radio", { name: "None" }));
    await user.click(screen.getByRole("button", { name: "Save permissions" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You can't make this change for this member.",
    );
    expect(shopping.getByRole("radio", { name: "None" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Save permissions" })).toBeEnabled();
    expect(screen.getByText("1 change not saved")).toBeVisible();
  });

  it("says when the permissions can't be loaded", async () => {
    familyApi({ [`GET ${permissionsUrl(ola)}`]: () => problem("/problems/internal", 500) });
    renderApp(permissionsTab(ola), [shoppingList]);

    expect(await screen.findByText("Couldn't load the permissions. Try again.")).toBeVisible();
  });
});

const location: WebSurface = {
  key: "location",
  navLabelKey: "location:name",
  navIcon: "map-pin",
  routes: () => [],
};

const controlUrl = (member: Member) => `/api/v1/location/members/${member.id}/control`;

const connectionsUrl = (member: Member) => `/api/v1/location/connections/${member.id}`;

const connectionsChoice = (mayKnow: boolean): ConnectionsChoice => ({
  mayKnow,
  withoutSharing: false,
  decidedBy: "parent",
  connections: [{ id: "61cfa374-8293-4b12-8354-6f708192a3b4", name: "Home Assistant" }],
  places: [{ id: "72d0b485-93a4-4c23-9465-708192a3b4c5", name: "School", icon: "school" }],
  told: mayKnow ? [{ placeId: "72d0b485-93a4-4c23-9465-708192a3b4c5", state: "at" }] : null,
  unknownBecause: null,
});

/** The family with Location on: Ola's control as given, kept as each PUT leaves it. */
function locationApi({
  decides = false,
  historyDays = 7,
  locationOn = true,
  routes = {},
}: {
  readonly decides?: boolean;
  readonly historyDays?: HistoryDays;
  readonly locationOn?: boolean;
  readonly routes?: ApiRoutes;
} = {}) {
  let decidesOwnLocation = decides;
  const sharing: LocationSharing = {
    shareWith: [],
    pausedUntil: null,
    stopped: false,
    temporaryShares: [],
    checkInRecipients: [],
    noticeShown: true,
    historyDays,
    membersWithAccess: [],
  };
  return familyApi({
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: locationOn, requires: [], permission: "edit" }],
    }),
    [`GET ${permissionsUrl(ola)}`]: () => ({
      permissions: [
        { key: "location", permission: "edit", roleDefault: "edit", overridden: false },
      ],
    }),
    [`GET ${permissionsUrl(piotr)}`]: () => ({
      permissions: [
        { key: "location", permission: "edit", roleDefault: "edit", overridden: false },
      ],
    }),
    "GET /api/v1/location/sharing": () => sharing,
    [`GET ${controlUrl(ola)}`]: () => ({ decidesOwnLocation }),
    [`PUT ${controlUrl(ola)}`]: (call) => {
      ({ decidesOwnLocation } = locationControlSchema.parse(call.body));
      return new Response(null, { status: 204 });
    },
    [`GET ${connectionsUrl(ola)}`]: () =>
      decidesOwnLocation ? problem(problemTypes.forbidden, 403) : connectionsChoice(false),
    [`PUT ${connectionsUrl(ola)}`]: (call) =>
      connectionsChoice(setConnectionsChoiceSchema.parse(call.body).mayKnow),
    [`DELETE /api/v1/location/members/${ola.id}/history`]: () =>
      new Response(null, { status: 204 }),
    ...routes,
  });
}

function toasts() {
  return within(screen.getByRole("region", { name: "Notifications" }));
}

describe("a Child's location, on their Permissions tab", () => {
  it("lets a Parent choose what connections know, only while the Child doesn't decide", async () => {
    const calls = locationApi({ decides: true });
    const { user } = renderApp(permissionsTab(ola), [location]);
    const mayKnow = { name: "Connections may know which places Ola is at" };

    const row = await moduleRow("Location");
    const control = await row.findByRole("switch", { name: "Decides about their own location" });
    expect(row.queryByRole("switch", mayKnow)).toBeNull();

    await user.click(control);
    const choice = await row.findByRole("switch", mayKnow);
    expect(choice).toHaveAccessibleDescription(
      "Home Assistant learns whether Ola is at this place: School. Only from what Ola shares with you. Ola sees this choice and is told when you change it.",
    );
    await user.click(choice);
    expect(await row.findByText("at School")).toBeVisible();
    expect(calls.findLast((call) => call.method === "PUT")).toMatchObject({
      path: connectionsUrl(ola),
      body: { mayKnow: true },
    });

    await user.click(control);
    await waitFor(() => {
      expect(row.queryByRole("switch", mayKnow)).toBeNull();
    });
    // Never asked for while Ola decides, when the server refuses it.
    expect(
      calls.filter((call) => call.method === "GET" && call.path === connectionsUrl(ola)),
    ).toHaveLength(1);
  });

  it("shows whether the Child decides, and hands it over at once, telling the other Parents", async () => {
    const calls = locationApi();
    const { user } = renderApp(permissionsTab(ola), [location]);

    const row = await moduleRow("Location");
    const control = await row.findByRole("switch", { name: "Decides about their own location" });
    expect(control).not.toBeChecked();
    expect(control).toHaveAccessibleDescription(
      'On: Ola chooses whom to share with, and may pause or stop. Parents then see "Paused until …" or "Not sharing", never nothing. Off: Ola shares with every Parent.',
    );
    expect(
      await row.findByText("Kept 7 days. Deleting it is recorded in the audit log."),
    ).toBeVisible();
    expect(row.getByRole("button", { name: "Delete Ola's location history" })).toBeEnabled();

    await user.click(control);
    expect(await toasts().findByText("Ola now decides about their own location")).toBeVisible();
    expect(toasts().getByText("Anna was told.")).toBeVisible();
    expect(
      calls
        .filter((call) => call.method === "PUT" && call.path === controlUrl(ola))
        .map((call) => call.body),
    ).toEqual([{ decidesOwnLocation: true }]);
    await waitFor(() => {
      expect(control).toBeChecked();
    });
    // Ola's history is now Ola's alone to delete.
    expect(row.getByText("Only Ola can delete it while Ola decides.")).toBeVisible();
    expect(row.getByRole("button", { name: "Delete Ola's location history" })).toBeDisabled();
    // A switch, not a change to save.
    expect(screen.getByRole("button", { name: "Save permissions" })).toBeDisabled();
  });

  it("takes it back, telling the Child and the other Parents", async () => {
    const calls = locationApi({ decides: true });
    const { user } = renderApp(permissionsTab(ola), [location]);

    const row = await moduleRow("Location");
    const control = await row.findByRole("switch", { name: "Decides about their own location" });
    expect(control).toBeChecked();
    expect(row.getByText("Only Ola can delete it while Ola decides.")).toBeVisible();
    expect(row.getByRole("button", { name: "Delete Ola's location history" })).toBeDisabled();

    await user.click(control);
    expect(
      await toasts().findByText("Ola no longer decides about their own location"),
    ).toBeVisible();
    expect(toasts().getByText("Ola and Anna were told.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { decidesOwnLocation: false },
    ]);
  });

  it("says when the switch couldn't be changed", async () => {
    locationApi({
      routes: { [`PUT ${controlUrl(ola)}`]: () => problem(problemTypes.forbidden, 403) },
    });
    const { user } = renderApp(permissionsTab(ola), [location]);

    const row = await moduleRow("Location");
    await user.click(await row.findByRole("switch", { name: "Decides about their own location" }));
    expect(await toasts().findByText("You can't make this change for this member.")).toBeVisible();
    expect(row.getByRole("switch", { name: "Decides about their own location" })).not.toBeChecked();
  });

  it.each([
    { historyDays: 1, kept: "Kept 1 day. Deleting it is recorded in the audit log." },
    {
      historyDays: 0,
      kept: "Only the newest position is kept. Deleting it is recorded in the audit log.",
    },
  ] as const)("says the days kept: $historyDays", async ({ historyDays, kept }) => {
    locationApi({ historyDays });
    renderApp(permissionsTab(ola), [location]);

    const row = await moduleRow("Location");
    expect(await row.findByText(kept)).toBeVisible();
  });

  it("deletes the Child's history once confirmed", async () => {
    const calls = locationApi();
    const { user } = renderApp(permissionsTab(ola), [location]);

    const row = await moduleRow("Location");
    await user.click(await row.findByRole("button", { name: "Delete Ola's location history" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Delete Ola's location history?" }),
    );
    expect(
      dialog.getByText(
        "This deletes every position kept for Ola, the newest one too, so nobody sees where Ola was. It can't be undone.",
      ),
    ).toBeVisible();
    expect(dialog.getByText(/^Backups keep deleted positions until newer backups/)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Delete history" }));

    expect(await toasts().findByText("Ola's location history is deleted.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/location/members/${ola.id}/history`,
    ]);
  });

  it("isn't there for a Parent, nor asked for", async () => {
    const calls = locationApi({ routes: { "GET /api/v1/session": asAnna } });
    renderApp(permissionsTab(piotr), [location]);

    expect(await moduleRow("Location")).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Location history")).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/control"))).toBe(false);
  });

  it("isn't there while Location is off", async () => {
    const calls = locationApi({ locationOn: false });
    renderApp(permissionsTab(ola), [location]);

    expect(await moduleRow("Location")).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/control"))).toBe(false);
  });
});
