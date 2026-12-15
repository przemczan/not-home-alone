import {
  problemTypes,
  type EnabledSsoProvider,
  type Member,
  type SignInMethods,
  type SsoLink,
  type SsoProvider,
  type SsoProvidersSettings,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerNavigation } from "./api/sso.ts";
import { SSO_JOIN_DRAFT_KEY } from "./shell/sso-join-draft.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

let assign: ReturnType<typeof vi.fn<(url: string) => void>>;

beforeEach(() => {
  // jsdom can't leave the page; the provider's page is only asked for.
  assign = vi.fn<(url: string) => void>();
  vi.spyOn(providerNavigation, "assign").mockImplementation(assign);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

const google: EnabledSsoProvider = {
  id: "6f1c3a2b-4d5e-4f6a-8b7c-9d0e1f2a3b4c",
  kind: "google",
  name: "Google",
};
const github: EnabledSsoProvider = {
  id: "7a2d4b3c-5e6f-4a7b-9c8d-0e1f2a3b4c5d",
  kind: "github",
  name: "GitHub",
};
const providerUrl = "https://accounts.google.com/o/oauth2/v2/auth?state=abc";
const started = () => ({ url: providerUrl });
const noContent = () => new Response(null, { status: 204 });

const googleLink: SsoLink = {
  id: "8b3e5c4d-6f7a-4b8c-8d9e-1f2a3b4c5d6e",
  providerId: google.id,
  providerKind: "google",
  providerName: "Google",
  providerEnabled: true,
  email: "anna@example.com",
  createdAt: "2026-12-01T08:00:00.000Z",
  lastUsedAt: null,
};

describe("signing in with a provider", () => {
  it("offers each enabled provider and starts with the page's choices", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(),
      "GET /api/v1/sso/providers": () => ({ providers: [google, github] }),
      [`POST /api/v1/sso/${github.id}/start`]: started,
    });
    const { user } = renderApp("/sign-in?next=%2Fsettings%2Fsign-in");

    expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /This is a shared device/ }));
    await user.click(screen.getByRole("button", { name: "Continue with GitHub" }));

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(providerUrl);
    });
    expect(calls.find((call) => call.path === `/api/v1/sso/${github.id}/start`)?.body).toEqual({
      sharedDevice: true,
      returnTo: "/settings/sign-in",
    });
  });

  it("offers none while no provider is enabled", async () => {
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "GET /api/v1/sso/providers": () => ({ providers: [] }),
    });
    renderApp("/sign-in");

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Continue with/ })).toBeNull();
    expect(screen.queryByText("or")).toBeNull();
  });

  it("says when the provider's sign-in failed, and takes it off the address", async () => {
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
    });
    const { router } = renderApp("/sign-in?error=sign-in-failed");

    expect(
      await screen.findByText(
        "Signing in with that provider didn't work. Use a sign-in that's linked to your account, or your username and password.",
      ),
    ).toBeVisible();
    await vi.waitFor(() => {
      expect(router.state.location.searchStr).toBe("");
    });
  });
});

describe("joining with a provider", () => {
  it("starts with the typed details, without a password, and keeps them for coming back", async () => {
    window.history.replaceState(null, "", "/join#invite-token");
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: null }),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
      "POST /api/v1/invitations/accept/sso/start": started,
    });
    const { user } = renderApp("/join");

    const join = await screen.findByRole("button", { name: "Join with Google" });
    expect(
      screen.getByText(
        "You're joining as a Child. Choose your username and your name, then a passkey or a password, or join with a provider below.",
      ),
    ).toBeVisible();
    await user.click(join);
    expect(await screen.findByText("Enter a name of up to 60 characters.")).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/invitations/accept/sso/start")).toBe(false);

    await user.type(screen.getByLabelText("Username"), "ola");
    await user.type(screen.getByLabelText("Display name"), "Ola");
    await user.click(join);

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(providerUrl);
    });
    // The password isn't asked for on this path.
    expect(screen.queryByText(/The password is too short/)).toBeNull();
    const details = { token: "invite-token", username: "ola", displayName: "Ola" };
    expect(
      calls.find((call) => call.path === "/api/v1/invitations/accept/sso/start")?.body,
    ).toEqual({ ...details, providerId: google.id });
    expect(JSON.parse(window.sessionStorage.getItem(SSO_JOIN_DRAFT_KEY) ?? "null")).toEqual(
      details,
    );
  });

  it("takes the invitation and the details back after a failed join, saying why", async () => {
    window.sessionStorage.setItem(
      SSO_JOIN_DRAFT_KEY,
      JSON.stringify({ token: "invite-token", username: "ola", displayName: "Ola" }),
    );
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: null }),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
    });
    renderApp("/join?error=username-taken");

    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    expect(screen.getByLabelText("Username")).toHaveValue("ola");
    expect(screen.getByLabelText("Display name")).toHaveValue("Ola");
    expect(calls.find((call) => call.path === "/api/v1/invitations/inspect")?.body).toEqual({
      token: "invite-token",
    });
  });

  it("says the account is linked already", async () => {
    window.sessionStorage.setItem(
      SSO_JOIN_DRAFT_KEY,
      JSON.stringify({ token: "invite-token", username: "ola", displayName: "Ola" }),
    );
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: null }),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
    });
    renderApp("/join?error=already-linked");

    expect(
      await screen.findByText(
        "That account is already linked to a member. Join with another one, or set a password.",
      ),
    ).toBeVisible();
  });

  it("forgets the invitation once it no longer works", async () => {
    window.sessionStorage.setItem(
      SSO_JOIN_DRAFT_KEY,
      JSON.stringify({ token: "used-token", username: "ola", displayName: "Ola" }),
    );
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: null }),
    });
    renderApp("/join?error=invitation-invalid");

    expect(
      await screen.findByRole("heading", { name: "This invitation doesn't work" }),
    ).toBeVisible();
    expect(window.sessionStorage.getItem(SSO_JOIN_DRAFT_KEY)).toBeNull();
  });
});

const providersUrl = "/api/v1/settings/sso-providers";
const googleProvider: SsoProvider = {
  id: google.id,
  kind: "google",
  name: "Google",
  issuer: "https://accounts.google.com",
  clientId: "google-client",
  clientSecretSet: true,
  enabled: true,
  linkCount: 2,
  redirectUri: `https://home.example/api/v1/sso/${google.id}/callback`,
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
};
const authentik: SsoProvider = {
  id: "9c4f6d5e-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
  kind: "oidc",
  name: "Authentik",
  issuer: "https://auth.example/application/o/home/",
  clientId: "authentik-client",
  clientSecretSet: true,
  enabled: false,
  linkCount: 0,
  redirectUri: "https://home.example/api/v1/sso/9c4f6d5e-7a8b-4c9d-8e0f-2a3b4c5d6e7f/callback",
  createdAt: "2026-12-02T08:00:00.000Z",
  updatedAt: "2026-12-02T08:00:00.000Z",
};
const newProviderId = "0d5a7e6f-8b9c-4d0e-9f1a-3b4c5d6e7f80";
const providerSettings: SsoProvidersSettings = {
  providers: [googleProvider, authentik],
  newProviderId,
  newRedirectUri: `https://home.example/api/v1/sso/${newProviderId}/callback`,
};

describe("Settings › Sign-in › Providers", () => {
  it("lists the providers, and keeps one with linked sign-ins", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
    });
    renderApp("/settings/sign-in");

    const group = await screen.findByRole("region", { name: "Providers" });
    const list = await within(group).findByRole("list", { name: "Providers" });
    expect(within(list).getByText("2 linked sign-ins")).toBeVisible();
    expect(within(list).getByText("OpenID Connect")).toBeVisible();
    expect(within(list).getByRole("switch", { name: "Enable Google" })).toBeChecked();
    expect(within(list).getByRole("switch", { name: "Enable Authentik" })).not.toBeChecked();
    const remove = within(list).getByRole("button", { name: "Remove Google" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so it can't be removed. Disable it instead.",
    );
    expect(within(list).getByRole("button", { name: "Remove Authentik" })).toBeEnabled();
  });

  it("adds a generic provider, showing its redirect URI and steps before it is saved", async () => {
    let discovered = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`POST ${providersUrl}`]: () => {
        if (!discovered) {
          discovered = true;
          return problem(problemTypes.ssoDiscoveryFailed, 422);
        }
        return Response.json(authentik, { status: 201 });
      },
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Add provider" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a provider" });
    expect(within(dialog).getByText(providerSettings.newRedirectUri)).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Copy redirect URI" })).toBeVisible();
    expect(within(dialog).getByText(/Google Cloud Console/)).toBeVisible();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Google");
    expect(within(dialog).queryByLabelText("Issuer")).toBeNull();

    await user.selectOptions(within(dialog).getByLabelText("Kind"), "oidc");
    expect(within(dialog).getByText(/register a confidential client/)).toBeVisible();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("");
    await user.type(within(dialog).getByLabelText("Name"), "Authentik");
    await user.type(
      within(dialog).getByLabelText("Issuer"),
      "https://auth.example/application/o/home/",
    );
    await user.type(within(dialog).getByLabelText("Client ID"), "authentik-client");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    expect(await within(dialog).findByText("Enter the client secret.")).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(dialog).getByLabelText("Client secret"), "s3cret");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    expect(
      await within(dialog).findByText(
        "The issuer didn't answer as an OpenID Connect provider. Check the address.",
      ),
    ).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Provider added")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Add a provider" })).toBeNull();
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({
      id: newProviderId,
      kind: "oidc",
      name: "Authentik",
      issuer: "https://auth.example/application/o/home/",
      clientId: "authentik-client",
      clientSecret: "s3cret",
      enabled: true,
    });
  });

  it("keeps the stored secret when the field is left empty", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`PUT ${providersUrl}/${google.id}`]: () => googleProvider,
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Google" });
    expect(within(dialog).getByText(googleProvider.redirectUri)).toBeVisible();
    expect(within(dialog).getByLabelText("Kind")).toBeDisabled();
    const secret = within(dialog).getByLabelText("Client secret");
    expect(secret).toHaveValue("");
    expect(secret).toHaveAccessibleDescription("A secret is set. Leave this empty to keep it.");
    const clientId = within(dialog).getByLabelText("Client ID");
    await user.clear(clientId);
    await user.type(clientId, "new-client");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Provider saved")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "Google",
      clientId: "new-client",
      enabled: true,
    });
  });

  it("disables a provider with its switch", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`PUT ${providersUrl}/${google.id}`]: () => ({ ...googleProvider, enabled: false }),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("switch", { name: "Enable Google" }));

    await vi.waitFor(() => {
      expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
        name: "Google",
        clientId: "google-client",
        enabled: false,
      });
    });
  });

  it("removes a provider once confirmed, and says why the server kept one in use", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      // A sign-in was linked to it since the page loaded.
      [`DELETE ${providersUrl}/${authentik.id}`]: () => problem(problemTypes.ssoProviderInUse, 409),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Remove Authentik" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Authentik?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove provider" }));

    // Google's note, and what the server said of Authentik.
    const group = screen.getByRole("region", { name: "Providers" });
    expect(
      await within(group).findAllByText(
        "Sign-ins are linked to it, so it can't be removed. Disable it instead.",
      ),
    ).toHaveLength(2);
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("says a change needs a recent sign-in when the admin cancels", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      "GET /api/v1/account/sign-in-methods": () => withPassword,
      [`PUT ${providersUrl}/${google.id}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("switch", { name: "Enable Google" }));
    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("Confirm it's you to change the providers.")).toBeVisible();
  });
});

const withPassword: SignInMethods = {
  methods: [{ kind: "password" }],
  secondFactors: [],
  recoveryCodesLeft: 0,
  secondFactorRequired: false,
  secondStepRequired: false,
};
const methodsUrl = "/api/v1/account/sign-in-methods";

describe("Account › Sign-in methods › Linked sign-ins", () => {
  it("lists the linked sign-ins and links another provider", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => ({
        ...withPassword,
        methods: [{ kind: "password" }, { kind: "sso", link: googleLink }],
      }),
      "GET /api/v1/sso/providers": () => ({ providers: [google, github] }),
      "POST /api/v1/account/sso-links/start": started,
    });
    const { user } = renderApp("/account/sign-in-methods");

    const links = await screen.findByRole("list", { name: "Linked sign-ins" });
    expect(within(links).getByText("Google")).toBeVisible();
    expect(within(links).getByText("anna@example.com")).toBeVisible();
    expect(within(links).getByText(/never used/)).toBeVisible();
    // Google is linked already.
    expect(screen.queryByRole("button", { name: "Link Google" })).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Link GitHub" }));

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(providerUrl);
    });
    expect(calls.find((call) => call.path === "/api/v1/account/sso-links/start")?.body).toEqual({
      providerId: github.id,
    });
  });

  it("unlinks once confirmed, and says why the server kept the last way of signing in", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => ({
        ...withPassword,
        // The password was removed elsewhere since the page loaded.
        methods: [{ kind: "password" }, { kind: "sso", link: googleLink }],
      }),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
      [`DELETE /api/v1/account/sso-links/${googleLink.id}`]: () =>
        problem(problemTypes.lastSignInMethod, 409),
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Unlink Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Unlink Google?" });
    await user.click(within(dialog).getByRole("button", { name: "Unlink" }));

    expect(
      await screen.findByText(
        "This is your only way of signing in, so it can't be unlinked. Set a password or link another sign-in first.",
      ),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("keeps the only sign-in of a member without a password, and notes a disabled provider", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => ({
        ...withPassword,
        methods: [{ kind: "sso", link: { ...googleLink, providerEnabled: false } }],
      }),
      "GET /api/v1/sso/providers": () => ({ providers: [] }),
    });
    renderApp("/account/sign-in-methods");

    const unlink = await screen.findByRole("button", { name: "Unlink Google" });
    expect(unlink).toBeDisabled();
    expect(unlink).toHaveAccessibleDescription(
      "This is your only way of signing in, so it can't be unlinked. Set a password or link another sign-in first.",
    );
    expect(screen.getByText("Provider disabled")).toBeVisible();
    expect(screen.getByText("You have no password.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Set password" })).toBeVisible();
  });

  it("says when the account was linked to a member already", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => withPassword,
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
    });
    renderApp("/account/sign-in-methods?error=already-linked");

    expect(
      await screen.findByText(
        "That account is already linked to a member, so it can't be linked to you.",
      ),
    ).toBeVisible();
  });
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
const ola: Member = {
  id: "2d8b6f3a-4e5c-4d7e-8f1a-2b3c4d5e6f7a",
  username: "ola",
  displayName: "Ola",
  role: "child",
  isAdmin: false,
  state: "active",
  colour: "blue",
  avatarUrl: null,
  birthday: null,
};

describe("a member's linked sign-ins", () => {
  it("lets whoever manages them unlink one, but not their last way of signing in", async () => {
    let lastOne = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ id: anna.id }),
      "GET /api/v1/members": () => ({ members: [anna, ola] }),
      [`GET /api/v1/members/${ola.id}/sso-links`]: () => ({ links: [googleLink] }),
      [`DELETE /api/v1/members/${ola.id}/sso-links/${googleLink.id}`]: () => {
        if (lastOne) return noContent();
        lastOne = true;
        return problem(problemTypes.lastSignInMethod, 409);
      },
    });
    const { user } = renderApp(`/members/${ola.id}?tab=sign-in`);

    const section = await screen.findByRole("region", { name: "Linked sign-ins" });
    expect(await within(section).findByText("anna@example.com")).toBeVisible();
    await user.click(within(section).getByRole("button", { name: "Unlink Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Unlink Google from Ola?" });
    await user.click(within(dialog).getByRole("button", { name: "Unlink" }));

    expect(
      await screen.findByText(
        "It's Ola's only way of signing in, so it can't be unlinked. Set a one-time password first.",
      ),
    ).toBeVisible();

    await user.click(within(section).getByRole("button", { name: "Unlink Google" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Unlink Google from Ola?" })).getByRole(
        "button",
        { name: "Unlink" },
      ),
    );
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Unlinked Google from Ola.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(2);
  });

  it("isn't shown on a member's own page", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ id: anna.id }),
      "GET /api/v1/members": () => ({ members: [anna, ola] }),
    });
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Linked sign-ins" })).toBeNull();
  });
});

describe("confirming it's you with a provider", () => {
  it("offers a member without a password their linked providers, coming back to the page", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => ({
        ...withPassword,
        methods: [
          { kind: "sso", link: googleLink },
          {
            kind: "sso",
            link: {
              ...googleLink,
              id: "1e6b8f7a-9c0d-4e1f-8a2b-4c5d6e7f8091",
              providerId: github.id,
              providerKind: "github",
              providerName: "GitHub",
              providerEnabled: false,
            },
          },
        ],
      }),
      "GET /api/v1/sso/providers": () => ({ providers: [google] }),
      [`DELETE /api/v1/account/sso-links/${googleLink.id}`]: () =>
        problem(problemTypes.recentSignInRequired, 403),
      "POST /api/v1/session/confirm/sso/start": started,
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Unlink Google" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Unlink Google?" })).getByRole("button", {
        name: "Unlink",
      }),
    );

    const confirm = await screen.findByRole("dialog", { name: "Confirm it's you" });
    expect(within(confirm).queryByLabelText("Password")).toBeNull();
    // GitHub's provider is disabled, so it can't confirm.
    expect(within(confirm).queryByRole("button", { name: "Confirm with GitHub" })).toBeNull();
    await user.click(within(confirm).getByRole("button", { name: "Confirm with Google" }));

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(providerUrl);
    });
    expect(calls.find((call) => call.path === "/api/v1/session/confirm/sso/start")?.body).toEqual({
      providerId: google.id,
      returnTo: "/account/sign-in-methods",
    });
  });

  it("offers them next to the password", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => ({
        ...withPassword,
        methods: [{ kind: "password" }, { kind: "sso", link: googleLink }],
      }),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`PUT ${providersUrl}/${google.id}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("switch", { name: "Enable Google" }));
    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    expect(within(confirm).getByLabelText("Password")).toBeVisible();
    expect(
      await within(confirm).findByRole("button", { name: "Confirm with Google" }),
    ).toBeVisible();
  });

  it("says why confirming with a provider failed on the page it came back to", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
    });
    const { router } = renderApp("/?error=not-linked");

    const notifications = await screen.findByRole("region", { name: "Notifications" });
    expect(
      await within(notifications).findByText(
        "That account isn't one of your linked sign-ins, so it couldn't confirm it's you.",
      ),
    ).toBeVisible();
    await vi.waitFor(() => {
      expect(router.state.location.searchStr).toBe("");
    });
  });
});
