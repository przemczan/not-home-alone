import {
  problemTypes,
  type AddedMember,
  type Invitation,
  type Member,
  type SsoLink,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
  state: "setup-pending",
  colour: "blue",
  customColour: null,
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
  customColour: null,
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
  customColour: null,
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
  email: null,
  language: null,
  emailedAt: null,
};

/** An invitation emailed to Kasia, in Polish. */
const emailedInvitation: Invitation = {
  ...childInvitation,
  id: "61cf0374-8293-4b12-a354-6f708192a3b4",
  email: "kasia@example.com",
  language: "pl",
  emailedAt: "2026-12-12T10:00:00.000Z",
};

/** A member just added, with the set-up link they finish their account with. */
const zosia: AddedMember = {
  member: {
    id: "5b1e9263-8f7e-4a0f-9b3c-5e6f708192a4",
    username: "zosia",
    displayName: "Zosia",
    role: "child",
    isAdmin: false,
    state: "setup-pending",
    colour: "green",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
  setupLink: { url: "http://localhost/setup#zosia-token", expiresAt: "2026-12-16T10:00:00.000Z" },
};

const googleLink: SsoLink = {
  id: "8b3e5c4d-6f7a-4b8c-8d9e-1f2a3b4c5d6e",
  providerId: "9c4f6d5e-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
  providerKind: "google",
  providerName: "Google",
  providerEnabled: true,
  email: "ola@example.com",
  emailVerified: false,
  createdAt: "2026-12-01T08:00:00.000Z",
  lastUsedAt: null,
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

/** Each member's linked sign-ins: none. */
const ssoLinkRoutes: ApiRoutes = Object.fromEntries(
  [anna, piotr, ola, kuba].map((member) => [
    `GET /api/v1/members/${member.id}/sso-links`,
    () => ({ links: [] }),
  ]),
);

function familyApi(routes: ApiRoutes = {}) {
  return stubApi({
    "GET /api/v1/session": asAnna,
    "GET /api/v1/members": () => ({ members: [anna, piotr, ola, kuba] }),
    "GET /api/v1/invitations": () => ({ invitations: [] }),
    ...profileRoutes,
    ...permissionRoutes,
    ...ssoLinkRoutes,
    ...routes,
  });
}

/**
 * A screen `width` px wide: each `(min-width: Npx)` query holds from N px. Without it jsdom
 * matches no query, as a phone below 768px.
 */
function screenWidth(width: number) {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const min = /\(min-width:\s*(\d+)px\)/.exec(query);
    return Object.assign(matchMedia(query), {
      matches: min?.[1] !== undefined && width >= Number(min[1]),
    });
  });
}

/** The tabs in the tab bar named `name`, by their labels; none without a tab bar. */
function tabsOf(name: string): string[] {
  const bar = screen.queryByRole("tablist", { name });
  return bar === null
    ? []
    : within(bar)
        .getAllByRole("tab")
        .map((tab) => tab.textContent);
}

function notifications() {
  return within(screen.getByRole("region", { name: "Notifications" }));
}

/** Opens Add member from the page's header. */
async function openAddMember(user: ReturnType<typeof renderApp>["user"]) {
  await user.click(await screen.findByRole("button", { name: "Add member" }));
  return screen.findByRole("dialog", { name: "Add a member" });
}

describe("Members", () => {
  it("shows every member's role, admin mark and state, each leading to their page", async () => {
    const calls = familyApi({ "GET /api/v1/session": asOla });
    const { user, router } = renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Members", level: 1 })).toBeVisible();
    const list = await screen.findByRole("list", { name: "Members" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent(/Anna.*@anna.*Parent.*Admin/);
    expect(items[1]).toHaveTextContent(/Piotr.*Parent/);
    expect(items[1]).not.toHaveTextContent("Admin");
    expect(items[2]).toHaveTextContent(/Ola.*You.*Child.*Set-up pending/);
    expect(items[3]).toHaveTextContent(/Kuba.*Child.*Disabled/);
    // An active member has no state badge.
    expect(list).not.toHaveTextContent("Active");

    // A Child sees no invitations, never asks for them, and adds nobody.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add member" })).toBeNull();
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

  it("says when the members can't be loaded, and tries again", async () => {
    let fails = true;
    familyApi({
      "GET /api/v1/members": () =>
        fails ? problem("/problems/internal", 500) : { members: [anna, piotr, ola, kuba] },
    });
    const { user } = renderApp("/members");

    expect(await screen.findByText("Couldn't load the members.")).toBeVisible();
    fails = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    const list = await screen.findByRole("list", { name: "Members" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
  });

  it("says when a member's page can't be loaded, and tries again", async () => {
    let fails = true;
    familyApi({
      "GET /api/v1/members": () =>
        fails ? problem("/problems/internal", 500) : { members: [anna, piotr, ola, kuba] },
    });
    const { user } = renderApp(`/members/${ola.id}`);

    expect(await screen.findByText("Couldn't load the members.")).toBeVisible();
    fails = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Ola", level: 1 })).toBeVisible();
  });

  it("says it's only you so far, with Add member", async () => {
    familyApi({ "GET /api/v1/members": () => ({ members: [anna] }) });
    const { user } = renderApp("/members");

    expect(await screen.findByText("Only you so far")).toBeVisible();
    const add = screen.getAllByRole("button", { name: "Add member" });
    expect(add).toHaveLength(2);
    const [, emptyStateAdd] = add;
    if (emptyStateAdd === undefined) throw new Error("The empty state has no Add member.");
    await user.click(emptyStateAdd);
    expect(await screen.findByRole("dialog", { name: "Add a member" })).toBeVisible();
  });

  it("shows no invitations to a Parent who isn't an admin, not even sent to them", async () => {
    const calls = familyApi({ "GET /api/v1/session": asPiotr });
    const { router } = renderApp("/members?tab=invitations");

    expect(await screen.findByRole("list", { name: "Members" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add member" })).toBeVisible();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("list", { name: "Invitations" })).toBeNull();
    expect(screen.queryByText("No open invitations")).toBeNull();
    expect(calls.some((call) => call.path === "/api/v1/invitations")).toBe(false);
    expect(router.state.location.search).toEqual({ tab: "invitations" });
  });

  it("shows an admin the Invitations tab with its count, which ?tab=invitations opens", async () => {
    familyApi({ "GET /api/v1/invitations": () => ({ invitations: [childInvitation] }) });
    const { user, router } = renderApp("/members?tab=invitations");

    const open = await screen.findByRole("list", { name: "Invitations" });
    expect(within(open).getByText("Joins as a Child")).toBeVisible();
    expect(within(open).getByText(/made by Anna/)).toBeVisible();
    expect(tabsOf("Members")).toEqual(["Members", "Invitations1"]);
    expect(screen.getByRole("tab", { name: /^Invitations/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await user.click(screen.getByRole("tab", { name: "Members" }));
    expect(await screen.findByRole("list", { name: "Members" })).toBeVisible();
    expect(router.state.location.search).toEqual({});
    expect(screen.queryByRole("list", { name: "Invitations" })).toBeNull();

    await user.click(screen.getByRole("tab", { name: /^Invitations/ }));
    expect(await screen.findByRole("list", { name: "Invitations" })).toBeVisible();
    expect(router.state.location.search).toEqual({ tab: "invitations" });
  });

  it("lets an admin make an invitation in Add member and shows its link once, to copy", async () => {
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
          {
            invitation: parentInvitation,
            url: "http://localhost/join#invite-token",
            email: { status: "none" },
          },
          { status: 201 },
        );
      },
    });
    const { user } = renderApp("/members?tab=invitations");

    expect(await screen.findByText("No open invitations")).toBeVisible();
    const dialog = await openAddMember(user);
    // Opened from Invitations, it starts on the invitation.
    const way = within(dialog).getByRole("radiogroup", { name: "How they join" });
    expect(within(way).getByRole("radio", { name: "Invite with a link" })).toBeChecked();
    const role = within(dialog).getByRole("radiogroup", { name: "Joins as" });
    expect(within(role).getByRole("radio", { name: "Child" })).toBeChecked();
    const lifetime = within(dialog).getByRole("radiogroup", { name: "Link works for" });
    expect(within(lifetime).getByRole("radio", { name: "7 days" })).toBeChecked();

    await user.click(within(role).getByRole("radio", { name: "Parent" }));
    await user.click(within(lifetime).getByRole("radio", { name: "30 days" }));
    await user.click(within(dialog).getByRole("button", { name: "Create invitation" }));

    const shown = await screen.findByRole("dialog", { name: "Invitation link" });
    expect(within(shown).getByRole("textbox", { name: "Invitation link" })).toHaveTextContent(
      "http://localhost/join#invite-token",
    );
    expect(within(shown).getByText(/Hand this link to whoever joins as a Parent/)).toBeVisible();
    expect(within(shown).getByRole("button", { name: "Copy link" })).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      role: "parent",
      lifetimeInDays: 30,
    });

    await user.click(within(shown).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const open = await screen.findByRole("list", { name: "Invitations" });
    expect(within(open).getByText("Joins as a Parent")).toBeVisible();
    expect(screen.queryByText("http://localhost/join#invite-token")).toBeNull();
  });

  it("emails an invitation in the language chosen, and says it was sent", async () => {
    const calls = familyApi({
      "POST /api/v1/invitations": () =>
        Response.json(
          {
            invitation: emailedInvitation,
            url: "http://localhost/join#kasia-token",
            email: { status: "sent" },
          },
          { status: 201 },
        ),
    });
    const { user } = renderApp("/members?tab=invitations");

    const dialog = await openAddMember(user);
    const email = within(dialog).getByLabelText(/Their email/);
    expect(email).toHaveAccessibleDescription("Sent only when a mail server is set up.");
    const language = within(dialog).getByLabelText("Email language");
    expect(language).toHaveDisplayValue("The family's language (English)");

    // An address that isn't one is caught before anything is sent.
    await user.type(email, "kasia");
    await user.click(within(dialog).getByRole("button", { name: "Create invitation" }));
    expect(
      await within(dialog).findByText("Enter an email address, such as name@example.com."),
    ).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.clear(email);
    await user.type(email, " Kasia@Example.com ");
    await user.selectOptions(language, "Polski");
    await user.click(within(dialog).getByRole("button", { name: "Create invitation" }));

    const shown = await screen.findByRole("dialog", { name: "Invitation link" });
    expect(within(shown).getByText("Sent to kasia@example.com.")).toBeVisible();
    expect(within(shown).getByRole("textbox", { name: "Invitation link" })).toHaveTextContent(
      "http://localhost/join#kasia-token",
    );
    expect(within(shown).queryByText("The previous link no longer works.")).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      role: "child",
      lifetimeInDays: 7,
      email: "kasia@example.com",
      language: "pl",
    });
  });

  it.each([
    [{ status: "not-set" }, "No mail server is set up, so copy the link and hand it over."],
    [
      { status: "failed", reason: "connection-failed" },
      "Couldn't reach the mail server, so the email wasn't sent. Copy the link and hand it over.",
    ],
    [
      { status: "failed", reason: "authentication-failed" },
      "The mail server didn't accept its username or password, so the email wasn't sent. Copy the link and hand it over.",
    ],
    [
      { status: "failed", reason: "rejected" },
      "The mail server refused the email, so it wasn't sent. Copy the link and hand it over.",
    ],
  ])("says when an invitation's email wasn't sent (%o)", async (outcome, message) => {
    familyApi({
      "POST /api/v1/invitations": () =>
        Response.json(
          {
            invitation: { ...emailedInvitation, emailedAt: null },
            url: "http://localhost/join#kasia-token",
            email: outcome,
          },
          { status: 201 },
        ),
    });
    const { user } = renderApp("/members?tab=invitations");

    const dialog = await openAddMember(user);
    await user.type(within(dialog).getByLabelText(/Their email/), "kasia@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Create invitation" }));

    const shown = await screen.findByRole("dialog", { name: "Invitation link" });
    expect(within(shown).getByText(message)).toBeVisible();
    expect(within(shown).getByRole("textbox", { name: "Invitation link" })).toHaveTextContent(
      "http://localhost/join#kasia-token",
    );
  });

  it("sends an invitation that has no email without one, and says nothing about email", async () => {
    const calls = familyApi({
      "POST /api/v1/invitations": () =>
        Response.json(
          {
            invitation: childInvitation,
            url: "http://localhost/join#invite-token",
            email: { status: "none" },
          },
          { status: 201 },
        ),
    });
    const { user } = renderApp("/members?tab=invitations");

    const dialog = await openAddMember(user);
    await user.click(within(dialog).getByRole("button", { name: "Create invitation" }));

    const shown = await screen.findByRole("dialog", { name: "Invitation link" });
    expect(within(shown).queryByText(/Sent to|mail server/)).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      role: "child",
      lifetimeInDays: 7,
    });
  });

  it("shows whom an invitation was emailed to, and sends it again with a new link", async () => {
    let invitations = [emailedInvitation, childInvitation];
    const resent: Invitation = { ...emailedInvitation, emailedAt: "2026-12-14T09:00:00.000Z" };
    const calls = familyApi({
      "GET /api/v1/invitations": () => ({ invitations }),
      [`POST /api/v1/invitations/${emailedInvitation.id}/send-email`]: () => {
        invitations = [resent, childInvitation];
        return {
          invitation: resent,
          url: "http://localhost/join#new-token",
          email: { status: "sent" },
        };
      },
    });
    const { user } = renderApp("/members?tab=invitations");

    const open = await screen.findByRole("list", { name: "Invitations" });
    const [emailed, linkOnly] = within(open).getAllByRole("listitem");
    if (emailed === undefined || linkOnly === undefined) throw new Error("two invitations");
    expect(within(emailed).getByText(/^kasia@example\.com · emailed on /)).toBeVisible();
    expect(within(linkOnly).queryByRole("button", { name: "Send again" })).toBeNull();

    await user.click(within(emailed).getByRole("button", { name: "Send again" }));

    const shown = await screen.findByRole("dialog", { name: "Invitation link" });
    expect(within(shown).getByRole("textbox", { name: "Invitation link" })).toHaveTextContent(
      "http://localhost/join#new-token",
    );
    expect(within(shown).getByText("Sent to kasia@example.com.")).toBeVisible();
    expect(within(shown).getByText("The previous link no longer works.")).toBeVisible();
    expect(
      calls.filter(
        (call) => call.path === `/api/v1/invitations/${emailedInvitation.id}/send-email`,
      ),
    ).toHaveLength(1);

    await user.click(within(shown).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("says when an invitation can't be sent again", async () => {
    familyApi({
      "GET /api/v1/invitations": () => ({ invitations: [emailedInvitation] }),
      [`POST /api/v1/invitations/${emailedInvitation.id}/send-email`]: () =>
        problem(problemTypes.emailNotSet, 409),
    });
    const { user } = renderApp("/members?tab=invitations");

    const open = await screen.findByRole("list", { name: "Invitations" });
    await user.click(within(open).getByRole("button", { name: "Send again" }));

    expect(
      await screen.findByText("No mail server is set up. An admin sets one in Settings › Email."),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets an admin create an account, a Parent or a Child, and shows its set-up link", async () => {
    const calls = familyApi({
      "POST /api/v1/members": () => Response.json(zosia, { status: 201 }),
    });
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    // Opened from Members, it starts on the account.
    const way = within(dialog).getByRole("radiogroup", { name: "How they join" });
    expect(within(way).getByRole("radio", { name: "Create the account" })).toBeChecked();
    const role = within(dialog).getByRole("radiogroup", { name: "Role" });
    expect(within(role).getByRole("radio", { name: "Child" })).toBeChecked();
    expect(within(role).getByRole("radio", { name: "Parent" })).not.toBeChecked();

    // Both fields are checked before anything is sent.
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(dialog).getByLabelText("Display name"), "Zosia");
    await user.type(within(dialog).getByLabelText("Username"), "zosia");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));

    const shown = await screen.findByRole("dialog", { name: "Set-up link for Zosia" });
    expect(within(shown).getByRole("textbox", { name: "Set-up link for Zosia" })).toHaveTextContent(
      zosia.setupLink.url,
    );
    expect(within(shown).getByText(/Hand this link to Zosia in person/)).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      username: "zosia",
      displayName: "Zosia",
      role: "child",
    });

    await user.click(within(shown).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("lets a Parent who isn't an admin create only a Child's account", async () => {
    const calls = familyApi({
      "GET /api/v1/session": asPiotr,
      "POST /api/v1/members": () => Response.json(zosia, { status: 201 }),
    });
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    expect(within(dialog).queryByRole("radiogroup", { name: "How they join" })).toBeNull();
    expect(within(dialog).queryByRole("radiogroup", { name: "Role" })).toBeNull();
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(within(dialog).getByText(/As a Parent, you add a Child\./)).toBeVisible();

    await user.type(within(dialog).getByLabelText("Display name"), "Zosia");
    await user.type(within(dialog).getByLabelText("Username"), "zosia");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("dialog", { name: "Set-up link for Zosia" })).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      username: "zosia",
      displayName: "Zosia",
      role: "child",
    });
  });

  it("says a username is taken until it is changed", async () => {
    familyApi({ "POST /api/v1/members": () => problem(problemTypes.usernameTaken, 409) });
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    await user.type(within(dialog).getByLabelText("Display name"), "Zosia");
    await user.type(within(dialog).getByLabelText("Username"), "zosia");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));
    const taken = "That username is taken. Choose another.";
    expect(await within(dialog).findByText(taken)).toBeVisible();

    await user.type(within(dialog).getByLabelText("Username"), "2");
    expect(within(dialog).queryByText(taken)).toBeNull();
  });

  it("copies the link and says so", async () => {
    familyApi({ "POST /api/v1/members": () => Response.json(zosia, { status: 201 }) });
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    await user.type(within(dialog).getByLabelText("Display name"), "Zosia");
    await user.type(within(dialog).getByLabelText("Username"), "zosia");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));
    const shown = await screen.findByRole("dialog", { name: "Set-up link for Zosia" });
    await user.click(within(shown).getByRole("button", { name: "Copy link" }));

    expect(await navigator.clipboard.readText()).toBe(zosia.setupLink.url);
    expect(within(shown).getByRole("button", { name: "Copied" })).toBeVisible();
    expect(within(shown).getByText("Copied", { selector: "[role=status]" })).toBeInTheDocument();
  });

  it("selects the link and says to copy it by hand when the clipboard refuses", async () => {
    familyApi({ "POST /api/v1/members": () => Response.json(zosia, { status: 201 }) });
    const { user } = renderApp("/members");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));

    const dialog = await openAddMember(user);
    await user.type(within(dialog).getByLabelText("Display name"), "Zosia");
    await user.type(within(dialog).getByLabelText("Username"), "zosia");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));
    const shown = await screen.findByRole("dialog", { name: "Set-up link for Zosia" });
    await user.click(within(shown).getByRole("button", { name: "Copy link" }));

    const failed = "Couldn't copy the link. It's selected, so copy it yourself.";
    expect(await within(shown).findByText(failed)).toBeVisible();
    expect(
      within(shown).getByRole("textbox", { name: "Set-up link for Zosia" }),
    ).toHaveAccessibleDescription(failed);
    expect(window.getSelection()?.toString()).toBe(zosia.setupLink.url);
    expect(within(shown).getByRole("button", { name: "Copy link" })).toBeVisible();
  });

  it("revokes an open invitation once the admin confirms, and says so", async () => {
    let invitations = [childInvitation];
    const calls = familyApi({
      "GET /api/v1/invitations": () => ({ invitations }),
      [`DELETE /api/v1/invitations/${childInvitation.id}`]: () => {
        invitations = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp("/members?tab=invitations");

    const open = await screen.findByRole("list", { name: "Invitations" });
    await user.click(within(open).getByRole("button", { name: "Revoke" }));
    const dialog = await screen.findByRole("dialog", { name: "Revoke this invitation?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(within(open).getByRole("button", { name: "Revoke" }));
    const confirm = await screen.findByRole("dialog", { name: "Revoke this invitation?" });
    await user.click(within(confirm).getByRole("button", { name: "Revoke invitation" }));

    expect(await notifications().findByText("Revoked the invitation.")).toBeVisible();
    expect(await screen.findByText("No open invitations")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("opens Add member as a bottom sheet below 768px", async () => {
    screenWidth(390);
    familyApi();
    const { user } = renderApp("/members");

    const sheet = await openAddMember(user);
    expect(sheet).toHaveAttribute("data-vaul-drawer-direction", "bottom");
    expect(sheet.classList).not.toContain("w-form");
    expect(within(sheet).getByLabelText("Display name")).toBeVisible();
  });

  it("opens Add member as a dialog from 768px", async () => {
    screenWidth(768);
    familyApi();
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    expect(dialog.classList).toContain("w-form");
    expect(document.body.querySelector("[data-vaul-drawer]")).toBeNull();
    expect(within(dialog).getByLabelText("Display name")).toBeVisible();
  });
});

/** The actions on the member's page, by their buttons. */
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

/** Picks a tab of the member's page, and waits for its panel. */
async function pickTab(user: ReturnType<typeof renderApp>["user"], name: string) {
  await user.click(screen.getByRole("tab", { name }));
  await waitFor(() => {
    expect(screen.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
  });
}

describe("a member's page", () => {
  it("offers a Child nothing to change", async () => {
    familyApi({ "GET /api/v1/session": asOla });
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.getByText("@anna")).toBeVisible();
    expect(screen.getByText("There's nothing you can change for this member.")).toBeVisible();
    expect(tabsOf("Anna")).toEqual([]);
    expect(shownActions()).toEqual([]);
  });

  it("shows a Parent who isn't an admin every tab for a Child, and none for a Parent", async () => {
    familyApi({ "GET /api/v1/session": asPiotr });
    const { user, router } = renderApp(`/members/${ola.id}`);

    expect(await screen.findByRole("heading", { name: "Ola", level: 1 })).toBeVisible();
    expect(tabsOf("Ola")).toEqual(["Profile", "Permissions", "Sign-in", "Access"]);
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveAttribute("aria-selected", "true");

    await pickTab(user, "Sign-in");
    expect(router.state.location.search).toEqual({ tab: "sign-in" });
    expect(shownActions()).toEqual([
      "Create set-up link",
      "Set one-time password",
      "End all sessions",
    ]);
    await pickTab(user, "Access");
    expect(shownActions()).toEqual(["Disable", "Remove member"]);

    await router.navigate({ to: "/members/$memberId", params: { memberId: anna.id } });
    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(tabsOf("Anna")).toEqual([]);
    expect(screen.getByText("There's nothing you can change for this member.")).toBeVisible();
    expect(shownActions()).toEqual([]);
  });

  it("shows an admin every tab for a Parent, with Make admin, and Enable for a disabled member", async () => {
    familyApi();
    const { router } = renderApp(`/members/${piotr.id}?tab=sign-in`);

    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(tabsOf("Piotr")).toEqual(["Profile", "Permissions", "Sign-in", "Access"]);
    expect(shownActions()).toEqual([
      "Create set-up link",
      "Set one-time password",
      "End all sessions",
    ]);

    await router.navigate({ href: `/members/${piotr.id}?tab=access` });
    await screen.findByRole("button", { name: "Make admin" });
    expect(shownActions()).toEqual(["Disable", "Make admin", "Remove member"]);

    await router.navigate({ href: `/members/${kuba.id}?tab=access` });
    expect(await screen.findByRole("heading", { name: "Kuba", level: 1 })).toBeVisible();
    expect(shownActions()).toEqual(["Enable", "Remove member"]);
  });

  it("shows an admin only Access on their own page, to stop being admin", async () => {
    familyApi();
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(tabsOf("Anna")).toEqual(["Access"]);
    expect(shownActions()).toEqual(["Stop being admin"]);
    expect(
      screen.getByText("Your own profile, password and sessions are on your account pages."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Open your account" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
  });

  it("leads a Parent who isn't an admin from their own page to their account", async () => {
    familyApi({ "GET /api/v1/session": asPiotr });
    renderApp(`/members/${piotr.id}`);

    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(tabsOf("Piotr")).toEqual([]);
    expect(shownActions()).toEqual([]);
    expect(
      screen.getByText("Your own profile, password and sessions are on your account pages."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Open your account" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
  });

  it("opens the tab ?tab= asks for, and the first one shown for any other", async () => {
    familyApi({ "GET /api/v1/session": asPiotr });
    const { router } = renderApp(`/members/${ola.id}?tab=permissions`);

    expect(await screen.findByRole("tab", { name: "Permissions" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByRole("region", { name: "Permissions" })).toBeVisible();

    await router.navigate({ href: `/members/${ola.id}?tab=nonsense` });
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Profile" })).toHaveAttribute("aria-selected", "true");
    });
    expect(screen.queryByRole("region", { name: "Permissions" })).toBeNull();
  });

  it("opens the first tab shown when ?tab= asks for one the viewer can't see", async () => {
    familyApi();
    renderApp(`/members/${anna.id}?tab=profile`);

    expect(await screen.findByRole("tab", { name: "Access" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("button", { name: "Stop being admin" })).toBeVisible();
  });

  it("makes a new set-up link at once and shows it to copy", async () => {
    const calls = familyApi({
      [`POST /api/v1/members/${ola.id}/setup-link`]: () =>
        Response.json(
          { url: "http://localhost/setup#new-token", expiresAt: "2026-12-13T10:00:00.000Z" },
          { status: 201 },
        ),
    });
    const { user } = renderApp(`/members/${ola.id}?tab=sign-in`);

    await user.click(await screen.findByRole("button", { name: "Create set-up link" }));

    const shown = await screen.findByRole("dialog", { name: "Set-up link for Ola" });
    expect(within(shown).getByRole("textbox", { name: "Set-up link for Ola" })).toHaveTextContent(
      "http://localhost/setup#new-token",
    );
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
    expect(within(shown).getByRole("button", { name: "Copy link" })).toBeVisible();

    await user.click(within(shown).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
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
    const { user } = renderApp(`/members/${ola.id}?tab=sign-in`);

    await user.click(await screen.findByRole("button", { name: "Set one-time password" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Set a one-time password for Ola",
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
    // The rejection was of the password as it was.
    expect(within(dialog).queryByText(/turned up in a data breach/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Set password" }));

    expect(
      await notifications().findByText("Set a one-time password for Ola. Hand it over in person."),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({
      password: "blue kite over the river",
    });
  });

  it("disables a member at once, says so, and undoes it", async () => {
    let olaNow: Member = ola;
    const calls = familyApi({
      "GET /api/v1/members": () => ({ members: [anna, piotr, olaNow, kuba] }),
      [`PUT /api/v1/members/${ola.id}/disabled`]: (call) => {
        const disabled =
          call.body !== null && typeof call.body === "object" && "disabled" in call.body
            ? call.body.disabled === true
            : false;
        olaNow = { ...ola, state: disabled ? "disabled" : "setup-pending" };
        return olaNow;
      },
    });
    const { user } = renderApp(`/members/${ola.id}?tab=access`);

    await user.click(await screen.findByRole("button", { name: "Disable" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await notifications().findByText("Disabled Ola's account.")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Enable" })).toBeVisible();
    expect(screen.getByText("Disabled")).toBeVisible();

    await user.click(notifications().getByRole("button", { name: "Undo" }));
    expect(await notifications().findByText("Enabled Ola's account.")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Disable" })).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { disabled: true },
      { disabled: false },
    ]);
  });

  it("ends every session of a member at once and says how many", async () => {
    const calls = familyApi({
      [`DELETE /api/v1/members/${ola.id}/sessions`]: () => ({ count: 2 }),
    });
    const { user } = renderApp(`/members/${ola.id}?tab=sign-in`);

    await user.click(await screen.findByRole("button", { name: "End all sessions" }));

    expect(await notifications().findByText("Ended 2 sessions.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("makes a Parent an admin at once, and offers Undo", async () => {
    let piotrNow: Member = piotr;
    const calls = familyApi({
      "GET /api/v1/members": () => ({ members: [anna, piotrNow, ola, kuba] }),
      [`PUT /api/v1/members/${piotr.id}/admin`]: () => {
        piotrNow = { ...piotr, isAdmin: true };
        return piotrNow;
      },
    });
    const { user } = renderApp(`/members/${piotr.id}?tab=access`);

    await user.click(await screen.findByRole("button", { name: "Make admin" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await notifications().findByText("Made Piotr an admin.")).toBeVisible();
    expect(notifications().getByRole("button", { name: "Undo" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Remove admin" })).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ isAdmin: true });
  });

  it("unlinks a member's sign-in with a provider once confirmed", async () => {
    let links = [googleLink];
    const calls = familyApi({
      [`GET /api/v1/members/${ola.id}/sso-links`]: () => ({ links }),
      [`DELETE /api/v1/members/${ola.id}/sso-links/${googleLink.id}`]: () => {
        links = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp(`/members/${ola.id}?tab=sign-in`);

    const section = await screen.findByRole("region", { name: "Linked sign-ins" });
    expect(await within(section).findByText("ola@example.com")).toBeVisible();
    await user.click(within(section).getByRole("button", { name: "Unlink Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Unlink Google from Ola?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(within(section).getByRole("button", { name: "Unlink Google" }));
    const confirm = await screen.findByRole("dialog", { name: "Unlink Google from Ola?" });
    await user.click(within(confirm).getByRole("button", { name: "Unlink" }));

    expect(await notifications().findByText("Unlinked Google from Ola.")).toBeVisible();
    expect(await within(section).findByText("Ola has no linked sign-ins.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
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
    const { user, router } = renderApp(`/members/${ola.id}?tab=access`);

    expect(await screen.findByRole("region", { name: "Danger zone" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Remove from the family" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Remove member" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Ola from the family?" });
    expect(dialog).toHaveTextContent("Shared items, chat messages and history stay");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Remove member" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove Ola from the family?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove member" }));

    expect(await notifications().findByText("Removed Ola from the family.")).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/members");
    });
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
    const { router } = renderApp(`/members/${anna.id}?tab=access`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Remove from the family" })).toBeNull();

    await router.navigate({ href: `/members/${piotr.id}?tab=access` });
    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Remove member" })).toBeNull();
  });

  it("asks before an admin stops being one, and says the family needs an admin when the last would go", async () => {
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
    const { user } = renderApp(`/members/${piotr.id}?tab=access`);

    await user.click(await screen.findByRole("button", { name: "Make admin" }));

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
