import { problemTypes, type Invitation, type Member } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  avatarUrl: null,
  birthday: null,
};
const ola: Member = {
  id: "2d8b6f3a-4e5c-4d7e-8f1a-2b3c4d5e6f7a",
  username: "ola",
  displayName: "Ola",
  role: "child",
  isAdmin: false,
  state: "setup-pending",
  colour: "blue",
  avatarUrl: null,
  birthday: null,
};
const kuba: Member = {
  id: "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081",
  username: "kuba",
  displayName: "Kuba",
  role: "child",
  isAdmin: false,
  state: "disabled",
  colour: "teal",
  avatarUrl: null,
  birthday: null,
};

/** Left the family: only their display name and colour stay, under a placeholder username. */
const ewa: Member = {
  id: "4a0d8152-7e6d-4f9e-8a2b-4d5e6f708193",
  username: "removed:4a0d8152-7e6d-4f9e-8a2b-4d5e6f708193",
  displayName: "Ewa",
  role: "child",
  isAdmin: false,
  state: "removed",
  colour: "green",
  avatarUrl: null,
  birthday: null,
};

const asAnna = () => signedInAs({ id: anna.id, displayName: "Anna", isAdmin: true });
const asPiotr = () =>
  signedInAs({ id: piotr.id, username: "piotr", displayName: "Piotr", isAdmin: false });
const asOla = () =>
  signedInAs({ id: ola.id, username: "ola", displayName: "Ola", role: "child", isAdmin: false });

const childInvitation: Invitation = {
  id: "4fad8152-6071-4f90-a132-4d5e6f708192",
  role: "child",
  createdBy: anna.id,
  createdAt: "2026-12-12T10:00:00.000Z",
  expiresAt: "2026-12-19T10:00:00.000Z",
};

/** Each member's profile, as whoever manages them reads it. */
const profileRoutes: ApiRoutes = Object.fromEntries(
  [anna, piotr, ola, kuba].map((member) => [
    `GET /api/v1/members/${member.id}/profile`,
    () => ({ ...member, email: null, language: null, timeZone: null }),
  ]),
);

/** Each member's permissions, with no modules here, as whoever manages them reads them. */
const permissionRoutes: ApiRoutes = Object.fromEntries(
  [anna, piotr, ola, kuba].map((member) => [
    `GET /api/v1/members/${member.id}/permissions`,
    () => ({ permissions: [] }),
  ]),
);

function familyApi(routes: ApiRoutes = {}) {
  return stubApi({
    "GET /api/v1/session": asAnna,
    "GET /api/v1/members": () => ({ members: [anna, piotr, ola, kuba] }),
    "GET /api/v1/invitations": () => ({ invitations: [] }),
    ...profileRoutes,
    ...permissionRoutes,
    ...routes,
  });
}

describe("Members", () => {
  it("shows every member's role, admin mark and state, each leading to their page", async () => {
    const calls = familyApi({ "GET /api/v1/session": asOla });
    const { user, router } = renderApp("/members");

    const list = await screen.findByRole("list", { name: "Members" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent(/Anna.*Parent.*Admin.*Active/);
    expect(items[1]).toHaveTextContent(/Piotr.*Parent.*Active/);
    expect(items[2]).toHaveTextContent(/Ola.*Child.*Set-up pending/);
    expect(items[3]).toHaveTextContent(/Kuba.*Child.*Disabled/);

    // A Child sees no invitations, and never asks for them.
    expect(screen.queryByRole("heading", { name: "Invitations" })).toBeNull();
    expect(calls.some((call) => call.path === "/api/v1/invitations")).toBe(false);

    await user.click(within(list).getByRole("link", { name: /Kuba/ }));
    expect(await screen.findByRole("heading", { name: "Kuba", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/members/${kuba.id}`);
  });

  it("leaves out members who left or were removed", async () => {
    familyApi({ "GET /api/v1/members": () => ({ members: [anna, piotr, ola, kuba, ewa] }) });
    renderApp("/members");

    const list = await screen.findByRole("list", { name: "Members" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(within(list).queryByText("Ewa")).toBeNull();
  });

  it("shows no invitations to a Parent who isn't an admin", async () => {
    const calls = familyApi({ "GET /api/v1/session": asPiotr });
    renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Add a member" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Invitations" })).toBeNull();
    expect(calls.some((call) => call.path === "/api/v1/invitations")).toBe(false);
  });

  it("lets an admin make an invitation and shows its link once", async () => {
    let invitations: Invitation[] = [];
    const parentInvitation: Invitation = {
      ...childInvitation,
      id: "50be9263-7182-4a01-b243-5e6f708192a3",
      role: "parent",
      expiresAt: "2027-01-11T10:00:00.000Z",
    };
    const calls = familyApi({
      "GET /api/v1/invitations": () => ({ invitations }),
      "POST /api/v1/invitations": () => {
        invitations = [parentInvitation];
        return Response.json(
          { invitation: parentInvitation, url: "http://localhost/join#invite-token" },
          { status: 201 },
        );
      },
    });
    const { user } = renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Invitations" })).toBeVisible();
    expect(await screen.findByText("No open invitations.")).toBeVisible();
    const role = screen.getByRole("radiogroup", { name: "Joins as" });
    expect(within(role).getByRole("radio", { name: "Child" })).toBeChecked();
    const lifetime = screen.getByRole("radiogroup", { name: "Link works for" });
    expect(within(lifetime).getByRole("radio", { name: "7 days" })).toBeChecked();

    await user.click(within(role).getByRole("radio", { name: "Parent" }));
    await user.click(within(lifetime).getByRole("radio", { name: "30 days" }));
    await user.click(screen.getByRole("button", { name: "Create invitation" }));

    expect(await screen.findByRole("group", { name: "Invitation link" })).toHaveTextContent(
      "http://localhost/join#invite-token",
    );
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      role: "parent",
      lifetimeInDays: 30,
    });
    const open = await screen.findByRole("list", { name: "Open invitations" });
    expect(within(open).getByText("Joins as a Parent")).toBeVisible();
  });

  it("revokes an open invitation once the admin confirms", async () => {
    let invitations = [childInvitation];
    const calls = familyApi({
      "GET /api/v1/invitations": () => ({ invitations }),
      [`DELETE /api/v1/invitations/${childInvitation.id}`]: () => {
        invitations = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp("/members");

    const open = await screen.findByRole("list", { name: "Open invitations" });
    await user.click(within(open).getByRole("button", { name: "Revoke" }));
    const dialog = await screen.findByRole("dialog", { name: "Revoke this invitation?" });
    await user.click(within(dialog).getByRole("button", { name: "Revoke invitation" }));

    expect(await screen.findByText("No open invitations.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });
});

/** The actions on the member's page, by the buttons that open them. */
const allActions = [
  "Create set-up link",
  "Set one-time password",
  "End all sessions",
  "Disable",
  "Enable",
  "Make admin",
  "Remove admin",
  "Stop being admin",
  "Remove member",
];

function shownActions(): string[] {
  return allActions.filter((name) => screen.queryByRole("button", { name }) !== null);
}

describe("a member's page", () => {
  it("offers a Child nothing to change", async () => {
    familyApi({ "GET /api/v1/session": asOla });
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.getByText("Username: anna")).toBeVisible();
    expect(screen.getByText("There's nothing you can change for this member.")).toBeVisible();
    expect(shownActions()).toEqual([]);
  });

  it("lets a Parent who isn't an admin manage a Child, and no Parent", async () => {
    familyApi({ "GET /api/v1/session": asPiotr });
    const { router } = renderApp(`/members/${ola.id}`);

    expect(await screen.findByRole("heading", { name: "Ola", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual([
      "Create set-up link",
      "Set one-time password",
      "End all sessions",
      "Disable",
      "Remove member",
    ]);
    expect(screen.queryByRole("heading", { name: "Admin" })).toBeNull();

    await router.navigate({ to: "/members/$memberId", params: { memberId: anna.id } });
    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual([]);
  });

  it("lets an admin manage a Parent and mark them admin, and offers Enable for a disabled member", async () => {
    familyApi();
    const { router } = renderApp(`/members/${piotr.id}`);

    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual([
      "Create set-up link",
      "Set one-time password",
      "End all sessions",
      "Disable",
      "Make admin",
      "Remove member",
    ]);

    await router.navigate({ to: "/members/$memberId", params: { memberId: kuba.id } });
    expect(await screen.findByRole("heading", { name: "Kuba", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual([
      "Create set-up link",
      "Set one-time password",
      "End all sessions",
      "Enable",
      "Remove member",
    ]);
  });

  it("lets an admin only stop being admin on their own page", async () => {
    familyApi();
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual(["Stop being admin"]);
  });

  it("makes a new set-up link once confirmed and shows it to copy", async () => {
    const calls = familyApi({
      [`POST /api/v1/members/${ola.id}/setup-link`]: () =>
        Response.json(
          { url: "http://localhost/setup#new-token", expiresAt: "2026-12-13T10:00:00.000Z" },
          { status: 201 },
        ),
    });
    const { user } = renderApp(`/members/${ola.id}`);

    await user.click(await screen.findByRole("button", { name: "Create set-up link" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a set-up link for Ola?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Create set-up link" }));
    const confirm = await screen.findByRole("dialog", { name: "Create a set-up link for Ola?" });
    await user.click(within(confirm).getByRole("button", { name: "Create link" }));

    expect(await screen.findByRole("group", { name: "Set-up link" })).toHaveTextContent(
      "http://localhost/setup#new-token",
    );
    expect(screen.getByRole("heading", { name: "Set-up link for Ola" })).toBeVisible();
  });

  it("sets a one-time password under the password rules", async () => {
    let attempts = 0;
    const calls = familyApi({
      [`POST /api/v1/members/${ola.id}/one-time-password`]: () => {
        attempts += 1;
        return attempts === 1
          ? problem(problemTypes.passwordRejected, 422, { reasons: ["breached"] })
          : new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp(`/members/${ola.id}`);

    await user.click(await screen.findByRole("button", { name: "Set one-time password" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Set a one-time password for Ola?",
    });
    const field = within(dialog).getByLabelText("One-time password");
    await user.type(field, "too short");
    await user.click(within(dialog).getByRole("button", { name: "Set password" }));
    expect(
      await within(dialog).findByText("The password is too short. Use at least 12 characters."),
    ).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.clear(field);
    await user.type(field, "password1234");
    await user.click(within(dialog).getByRole("button", { name: "Set password" }));
    expect(
      await within(dialog).findByText(
        "This password has turned up in a data breach. Choose another.",
      ),
    ).toBeVisible();

    await user.clear(field);
    await user.type(field, "blue kite over the river");
    await user.click(within(dialog).getByRole("button", { name: "Set password" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(
      await within(notifications).findByText("One-time password set. Hand it to Ola in person."),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({
      password: "blue kite over the river",
    });
  });

  it("disables a member once confirmed and shows them disabled", async () => {
    let olaNow: Member = ola;
    const calls = familyApi({
      "GET /api/v1/members": () => ({ members: [anna, piotr, olaNow, kuba] }),
      [`PUT /api/v1/members/${ola.id}/disabled`]: () => {
        olaNow = { ...ola, state: "disabled" };
        return olaNow;
      },
    });
    const { user } = renderApp(`/members/${ola.id}`);

    await user.click(await screen.findByRole("button", { name: "Disable" }));
    const dialog = await screen.findByRole("dialog", { name: "Disable Ola?" });
    await user.click(within(dialog).getByRole("button", { name: "Disable" }));

    expect(await screen.findByRole("button", { name: "Enable" })).toBeVisible();
    expect(screen.getByText("Disabled")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ disabled: true });
  });

  it("ends every session of a member and says how many", async () => {
    familyApi({
      [`DELETE /api/v1/members/${ola.id}/sessions`]: () => ({ count: 2 }),
    });
    const { user } = renderApp(`/members/${ola.id}`);

    await user.click(await screen.findByRole("button", { name: "End all sessions" }));
    const dialog = await screen.findByRole("dialog", { name: "End all of Ola's sessions?" });
    await user.click(within(dialog).getByRole("button", { name: "End all sessions" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Ended 2 sessions.")).toBeVisible();
  });

  it("removes a member once confirmed, then goes back to the members without them", async () => {
    let members = [anna, piotr, ola, kuba];
    const calls = familyApi({
      "GET /api/v1/session": asPiotr,
      "GET /api/v1/members": () => ({ members }),
      [`DELETE /api/v1/members/${ola.id}`]: () => {
        members = [anna, piotr, { ...ola, username: `removed:${ola.id}`, state: "removed" }, kuba];
        return new Response(null, { status: 204 });
      },
    });
    const { user, router } = renderApp(`/members/${ola.id}`);

    expect(await screen.findByRole("heading", { name: "Remove from the family" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Remove member" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Ola from the family?" });
    expect(dialog).toHaveTextContent("Shared items, chat messages and history stay");
    await user.click(within(dialog).getByRole("button", { name: "Remove member" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Ola is removed from the family.")).toBeVisible();
    expect(router.state.location.pathname).toBe("/members");
    const list = await screen.findByRole("list", { name: "Members" });
    await waitFor(() => {
      expect(within(list).queryByText("Ola")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/members/${ola.id}`,
    ]);
  });

  it("offers no removal to a Parent who isn't an admin on another Parent, nor on themselves", async () => {
    familyApi({ "GET /api/v1/session": asPiotr });
    const { router } = renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Remove from the family" })).toBeNull();

    await router.navigate({ to: "/members/$memberId", params: { memberId: piotr.id } });
    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Remove member" })).toBeNull();
  });

  it("says the family needs an admin when the last one would go", async () => {
    familyApi({
      [`PUT /api/v1/members/${anna.id}/admin`]: () => problem(problemTypes.lastAdmin, 409),
    });
    const { user } = renderApp(`/members/${anna.id}`);

    await user.click(await screen.findByRole("button", { name: "Stop being admin" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop being an admin?" });
    await user.click(within(dialog).getByRole("button", { name: "Stop being admin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The family needs at least one admin. Make another Parent an admin first.",
    );
  });

  it("asks for the password when the server wants a recent sign-in, and says so if declined", async () => {
    const calls = familyApi({
      [`PUT /api/v1/members/${piotr.id}/admin`]: () =>
        problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp(`/members/${piotr.id}`);

    await user.click(await screen.findByRole("button", { name: "Make admin" }));
    const dialog = await screen.findByRole("dialog", { name: "Make Piotr an admin?" });
    await user.click(within(dialog).getByRole("button", { name: "Make admin" }));

    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm your password to make this change.",
    );
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ isAdmin: true });
  });

  it("says a removed member is no longer there", async () => {
    familyApi({ "GET /api/v1/members": () => ({ members: [anna, piotr, ola, kuba, ewa] }) });
    renderApp(`/members/${ewa.id}`);

    expect(
      await screen.findByText("There is no such member. They may have been removed."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Ewa", level: 1 })).toBeNull();
  });

  it("says when there is no such member", async () => {
    familyApi();
    renderApp("/members/6a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d");

    expect(
      await screen.findByText("There is no such member. They may have been removed."),
    ).toBeVisible();
  });
});
