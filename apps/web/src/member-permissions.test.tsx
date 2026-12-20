import { problemTypes, type Member, type MemberPermissions } from "@nothomealone/contracts";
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
