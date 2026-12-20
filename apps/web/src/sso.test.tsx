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
  emailVerified: false,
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
    // A passkey is the only other way in.
    expect(
      within(screen.getByRole("group", { name: "Other ways to sign in" })).getAllByRole("button"),
    ).toEqual([screen.getByRole("button", { name: "Sign in with a passkey" })]);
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
  microsoftAccounts: null,
  appleKey: null,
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
  microsoftAccounts: null,
  appleKey: null,
  redirectUri: "https://home.example/api/v1/sso/9c4f6d5e-7a8b-4c9d-8e0f-2a3b4c5d6e7f/callback",
  createdAt: "2026-12-02T08:00:00.000Z",
  updatedAt: "2026-12-02T08:00:00.000Z",
};
const microsoftProvider: SsoProvider = {
  id: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e",
  kind: "microsoft",
  name: "Microsoft",
  issuer: "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0",
  clientId: "6731de76-14a6-49ae-97bc-6eba6914391e",
  clientSecretSet: true,
  enabled: true,
  linkCount: 0,
  microsoftAccounts: { choice: "personal", tenantId: null },
  appleKey: null,
  redirectUri: "https://home.example/api/v1/sso/5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e/callback",
  createdAt: "2026-12-03T08:00:00.000Z",
  updatedAt: "2026-12-03T08:00:00.000Z",
};
const appleProvider: SsoProvider = {
  id: "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
  kind: "apple",
  name: "Apple",
  issuer: "https://appleid.apple.com",
  clientId: "com.example.home.signin",
  clientSecretSet: true,
  enabled: true,
  linkCount: 0,
  microsoftAccounts: null,
  appleKey: { teamId: "A1B2C3D4E5", keyId: "K9L8M7N6P5" },
  redirectUri: "https://home.example/api/v1/sso/4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d/callback",
  createdAt: "2026-12-04T08:00:00.000Z",
  updatedAt: "2026-12-04T08:00:00.000Z",
};
/** A `.p8` file's text, as Apple's download has it; not a real key. */
const applePrivateKey =
  "-----BEGIN PRIVATE KEY-----\nMIGTAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBHkwdwIBAQQg\n-----END PRIVATE KEY-----";
const tenantId = "72f988bf-86f1-41af-91ab-2d7cd011db47";
const newProviderId = "0d5a7e6f-8b9c-4d0e-9f1a-3b4c5d6e7f80";
const providerSettings: SsoProvidersSettings = {
  providers: [googleProvider, authentik],
  newProviderId,
  newRedirectUri: `https://home.example/api/v1/sso/${newProviderId}/callback`,
};

describe("Settings › Sign-in › Sign-in providers", () => {
  it("offers the kinds while there is none, each a link that opens its dialog", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [] }),
    });
    renderApp("/settings/sign-in");

    // The loaded group replaces the one loading.
    expect(await screen.findByText("No sign-in providers yet")).toBeVisible();
    const group = screen.getByRole("region", { name: "Sign-in providers" });
    const choices = within(group).getByRole("list", { name: "Choose a provider" });
    expect(within(choices).getByRole("link", { name: "Set up Google" })).toHaveAttribute(
      "href",
      "/settings/sign-in?add=google",
    );
    expect(within(choices).getByRole("link", { name: "Set up GitHub" })).toHaveAttribute(
      "href",
      "/settings/sign-in?add=github",
    );
    expect(within(choices).getByRole("link", { name: "Set up Facebook" })).toHaveAttribute(
      "href",
      "/settings/sign-in?add=facebook",
    );
    expect(within(choices).getByRole("link", { name: "Set up Microsoft" })).toHaveAttribute(
      "href",
      "/settings/sign-in?add=microsoft",
    );
    expect(within(choices).getByRole("link", { name: "Set up Apple" })).toHaveAttribute(
      "href",
      "/settings/sign-in?add=apple",
    );
    const oidc = within(choices).getByRole("link", { name: "Set up OpenID Connect" });
    expect(oidc).toHaveAttribute("href", "/settings/sign-in?add=oidc");
    expect(oidc).toHaveAccessibleDescription(
      "Your own provider, such as Zitadel, Authentik, Keycloak or Authelia.",
    );
    // With no provider to add to, the kinds stand in for "Add provider".
    expect(within(group).queryByRole("button", { name: "Add provider" })).toBeNull();
  });

  it("lists the providers with their state, and edits one with its Edit button", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
    });
    const { user } = renderApp("/settings/sign-in");

    const list = await screen.findByRole("list", { name: "Sign-in providers" });
    const group = screen.getByRole("region", { name: "Sign-in providers" });
    const [googleRow, authentikRow] = within(list).getAllByRole("listitem");
    expect(within(googleRow!).getByText("Enabled")).toBeVisible();
    expect(within(googleRow!).getByText("Google · 2 linked sign-ins")).toBeVisible();
    expect(within(authentikRow!).getByText("Disabled")).toBeVisible();
    expect(
      within(authentikRow!).getByText("OpenID Connect · No linked sign-ins yet"),
    ).toBeVisible();
    expect(within(group).getByRole("button", { name: "Add provider" })).toBeVisible();

    await user.click(within(list).getByRole("button", { name: "Edit Authentik" }));
    expect(await screen.findByRole("dialog", { name: "Edit Authentik" })).toBeVisible();
  });

  it.each([
    ["oidc", "Set it up at the provider", /authorization code flow/],
    ["google", "Set it up at Google", /Google Cloud Console/],
  ] as const)(
    "opens the add dialog from ?add=%s with that kind chosen, and drops it on close",
    async (kind, setUp, step) => {
      stubApi({
        "GET /api/v1/session": () => signedInAs(),
        [`GET ${providersUrl}`]: () => providerSettings,
      });
      const { user, router } = renderApp(`/settings/sign-in?add=${kind}`);

      const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
      const picker = within(dialog).getByRole("radiogroup", { name: "Provider" });
      expect(
        within(picker).getByRole("radio", {
          name: kind === "oidc" ? "OpenID Connect" : "Google",
        }),
      ).toBeChecked();
      expect(within(dialog).getByRole("group", { name: setUp })).toBeVisible();
      expect(within(dialog).getByText(step)).toBeVisible();
      expect(within(dialog).getByLabelText("Name")).toHaveValue(kind === "oidc" ? "" : "Google");

      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await vi.waitFor(() => {
        expect(router.state.location.searchStr).toBe("");
      });
      expect(screen.queryByRole("dialog", { name: "Add a sign-in provider" })).toBeNull();
    },
  );

  it("opens nothing for a kind it doesn't know", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
    });
    renderApp("/settings/sign-in?add=okta");

    expect(await screen.findByRole("list", { name: "Sign-in providers" })).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the steps, the callback URL with Copy, and for OpenID Connect the issuer", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Add provider" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
    const callback = within(dialog).getByRole("group", { name: "Callback (redirect) URL" });
    expect(within(callback).getByText(providerSettings.newRedirectUri)).toBeVisible();
    expect(within(callback).getByRole("button", { name: "Copy callback URL" })).toBeVisible();
    expect(within(dialog).getByText("Paste it into the provider exactly as it is.")).toBeVisible();
    expect(within(dialog).queryByLabelText("Issuer URL")).toBeNull();
    expect(within(dialog).getByLabelText("Name")).toHaveAccessibleDescription(
      'On the sign-in button: "Sign in with Google". Up to 60 characters.',
    );

    await user.click(within(dialog).getByRole("radio", { name: "OpenID Connect" }));
    expect(
      within(dialog).getByText(
        "Using Zitadel? In your project, add a Web application with the authentication method Code.",
      ),
    ).toBeVisible();
    const issuer = within(dialog).getByLabelText("Issuer URL");
    expect(issuer).toHaveAttribute("placeholder", "https://<instance>.zitadel.cloud");
    expect(issuer).toHaveAccessibleDescription(
      "The provider's address, such as https://<instance>.zitadel.cloud for Zitadel.",
    );
    // The callback URL belongs to the new provider's id, whatever its kind.
    expect(within(dialog).getByText(providerSettings.newRedirectUri)).toBeVisible();
    // A name the admin didn't type follows the kind.
    expect(within(dialog).getByLabelText("Name")).toHaveValue("");
  });

  it("adds a Zitadel instance, saying on the issuer field when discovery failed", async () => {
    let discovered = false;
    const zitadel = "https://nowak-home.zitadel.cloud/";
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`POST ${providersUrl}`]: () => {
        if (!discovered) {
          discovered = true;
          return problem(problemTypes.ssoDiscoveryFailed, 422);
        }
        return Response.json({ ...authentik, name: "Zitadel" }, { status: 201 });
      },
    });
    const { user, router } = renderApp("/settings/sign-in?add=oidc");

    const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
    await user.type(within(dialog).getByLabelText("Name"), "Zitadel");
    await user.type(within(dialog).getByLabelText("Issuer URL"), zitadel);
    await user.type(within(dialog).getByLabelText("Client ID"), "301295744538462017");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    expect(await within(dialog).findByText("Enter the client secret.")).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(dialog).getByLabelText("Client secret"), "s3cret");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    const issuer = within(dialog).getByLabelText("Issuer URL");
    await vi.waitFor(() => {
      expect(issuer).toHaveAccessibleDescription(
        "The issuer didn't answer as an OpenID Connect provider. Check that https://nowak-home.zitadel.cloud/.well-known/openid-configuration opens.",
      );
    });
    expect(issuer).toHaveAttribute("aria-invalid", "true");

    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Zitadel added.")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Add a sign-in provider" })).toBeNull();
    expect(router.state.location.searchStr).toBe("");
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({
      id: newProviderId,
      kind: "oidc",
      name: "Zitadel",
      issuer: zitadel,
      clientId: "301295744538462017",
      clientSecret: "s3cret",
      enabled: true,
    });
  });

  it("adds a Facebook provider with its App ID and App secret", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`POST ${providersUrl}`]: () =>
        Response.json(
          { ...googleProvider, kind: "facebook", name: "Facebook", linkCount: 0 },
          { status: 201 },
        ),
    });
    const { user } = renderApp("/settings/sign-in?add=facebook");

    const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
    expect(within(dialog).getByRole("radio", { name: "Facebook" })).toBeChecked();
    expect(within(dialog).getByRole("group", { name: "Set it up at Facebook" })).toBeVisible();
    expect(within(dialog).getByText(/Valid OAuth Redirect URI/)).toBeVisible();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Facebook");
    expect(
      within(dialog).queryByRole("radiogroup", { name: "Accounts that can sign in" }),
    ).toBeNull();
    const clientId = within(dialog).getByLabelText("Client ID");
    expect(clientId).toHaveAccessibleDescription("The app's App ID.");
    await user.type(clientId, "1234567890123456");
    await user.type(within(dialog).getByLabelText("Client secret"), "app-s3cret");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Facebook added.")).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: newProviderId,
      kind: "facebook",
      name: "Facebook",
      clientId: "1234567890123456",
      clientSecret: "app-s3cret",
      enabled: true,
    });
  });

  it("adds a Microsoft provider for one organisation, asking for its tenant ID", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`POST ${providersUrl}`]: () => Response.json(microsoftProvider, { status: 201 }),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Add provider" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
    await user.click(within(dialog).getByRole("radio", { name: "Microsoft" }));
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Microsoft");
    const accounts = within(dialog).getByRole("radiogroup", { name: "Accounts that can sign in" });
    expect(within(accounts).getByRole("radio", { name: "Personal accounts" })).toBeChecked();
    expect(within(dialog).getByText(/“Personal Microsoft accounts only”/)).toBeVisible();
    expect(within(dialog).queryByLabelText("Directory (tenant) ID")).toBeNull();
    expect(within(dialog).queryByText(/xms_edov/)).toBeNull();

    await user.click(within(accounts).getByRole("radio", { name: "One organisation" }));
    expect(
      within(dialog).getByText(/“Accounts in this organizational directory only”/),
    ).toBeVisible();
    expect(within(dialog).getByText(/optional claim xms_edov/)).toBeVisible();
    // Pasted, as an admin copies them from the Entra admin center: typing a GUID key by key is slow.
    await user.click(within(dialog).getByLabelText("Client ID"));
    await user.paste("6731de76-14a6-49ae-97bc-6eba6914391e");
    await user.type(within(dialog).getByLabelText("Client secret"), "s3cret");
    const tenant = within(dialog).getByLabelText("Directory (tenant) ID");
    await user.type(tenant, "contoso");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    expect(tenant).toHaveAccessibleDescription(
      "Enter the Directory (tenant) ID in the form 00000000-0000-0000-0000-000000000000.",
    );
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.clear(tenant);
    await user.paste(` ${tenantId.toUpperCase()} `);
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Microsoft added.")).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: newProviderId,
      kind: "microsoft",
      name: "Microsoft",
      microsoftAccounts: { choice: "one-organisation", tenantId },
      clientId: "6731de76-14a6-49ae-97bc-6eba6914391e",
      clientSecret: "s3cret",
      enabled: true,
    });
  });

  it("sends a Microsoft provider's choice of accounts only when it changed", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [microsoftProvider] }),
      [`PUT ${providersUrl}/${microsoftProvider.id}`]: () => microsoftProvider,
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Microsoft" }));
    let dialog = await screen.findByRole("dialog", { name: "Edit Microsoft" });
    expect(within(dialog).getByRole("radio", { name: "Personal accounts" })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Microsoft saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "Microsoft",
      clientId: microsoftProvider.clientId,
      enabled: true,
    });

    await user.click(screen.getByRole("button", { name: "Edit Microsoft" }));
    dialog = await screen.findByRole("dialog", { name: "Edit Microsoft" });
    await user.click(
      within(dialog).getByRole("radio", { name: "Personal and work or school accounts" }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => {
      expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
    });
    expect(calls.filter((call) => call.method === "PUT").at(-1)?.body).toEqual({
      name: "Microsoft",
      clientId: microsoftProvider.clientId,
      enabled: true,
      microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
    });
  });

  it("locks a Microsoft provider's accounts and client ID while sign-ins are linked", async () => {
    const linked: SsoProvider = {
      ...microsoftProvider,
      linkCount: 3,
      microsoftAccounts: { choice: "one-organisation", tenantId },
    };
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [linked] }),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Microsoft" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Microsoft" });
    const accounts = within(dialog).getByRole("radiogroup", { name: "Accounts that can sign in" });
    expect(accounts).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so which accounts can sign in can't change.",
    );
    expect(within(accounts).getByRole("radio", { name: "One organisation" })).toBeChecked();
    for (const radio of within(accounts).getAllByRole("radio")) expect(radio).toBeDisabled();
    const tenant = within(dialog).getByLabelText("Directory (tenant) ID");
    expect(tenant).toHaveValue(tenantId);
    expect(tenant).toBeDisabled();
    const clientId = within(dialog).getByLabelText("Client ID");
    expect(clientId).toBeDisabled();
    expect(clientId).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its client ID can't change.",
    );
  });

  it("says on the client ID field when the server kept a Facebook client ID", async () => {
    const facebook: SsoProvider = {
      ...microsoftProvider,
      kind: "facebook",
      name: "Facebook",
      issuer: "https://www.facebook.com",
      clientId: "1234567890123456",
      microsoftAccounts: null,
    };
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [facebook] }),
      // A sign-in was linked to it since the page loaded.
      [`PUT ${providersUrl}/${facebook.id}`]: () => problem(problemTypes.ssoClientIdLocked, 409),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Facebook" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Facebook" });
    const clientId = within(dialog).getByLabelText("Client ID");
    expect(clientId).toBeEnabled();
    await user.clear(clientId);
    await user.type(clientId, "6543210987654321");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => {
      expect(clientId).toHaveAttribute("aria-invalid", "true");
    });
    expect(clientId).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its client ID can't change.",
    );
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("adds an Apple provider with its Services ID, team, key and the key's .p8 file", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`POST ${providersUrl}`]: () => Response.json(appleProvider, { status: 201 }),
    });
    const { user } = renderApp("/settings/sign-in?add=apple");

    const dialog = await screen.findByRole("dialog", { name: "Add a sign-in provider" });
    expect(within(dialog).getByRole("radio", { name: "Apple" })).toBeChecked();
    expect(within(dialog).getByRole("group", { name: "Set it up at Apple" })).toBeVisible();
    expect(
      within(dialog).getByText(/add home\.example under Domains and Subdomains/),
    ).toBeVisible();
    expect(within(dialog).getByText(/never localhost or http:\/\//)).toBeVisible();
    expect(
      within(dialog).getByText(/private relay address, which counts as confirmed/),
    ).toBeVisible();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Apple");
    expect(within(dialog).queryByLabelText("Client secret")).toBeNull();
    const servicesId = within(dialog).getByLabelText("Services ID");
    expect(servicesId).toHaveAccessibleDescription(
      "The Services ID's identifier, such as com.example.home.signin.",
    );
    await user.type(servicesId, "com.example.home.signin");
    await user.type(within(dialog).getByLabelText("Team ID"), "a1b2c3d4e");
    await user.type(within(dialog).getByLabelText("Key ID"), "k9l8m7n6p5");
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));
    expect(within(dialog).getByLabelText("Team ID")).toHaveAccessibleDescription(
      "Enter the Team ID: 10 letters and digits.",
    );
    const privateKey = within(dialog).getByLabelText("Private key");
    expect(privateKey).toHaveAccessibleDescription(
      "Choose the key's .p8 file, or paste its contents.",
    );
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(dialog).getByLabelText("Team ID"), "5");
    expect(within(dialog).getByRole("button", { name: "Choose .p8 file" })).toBeVisible();
    await user.upload(
      within(dialog).getByLabelText("Private key file"),
      new File([`${applePrivateKey}\n`], "AuthKey_K9L8M7N6P5.p8"),
    );
    await vi.waitFor(() => {
      expect(privateKey).toHaveValue(`${applePrivateKey}\n`);
    });
    await user.click(within(dialog).getByRole("button", { name: "Add provider" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Apple added.")).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: newProviderId,
      kind: "apple",
      name: "Apple",
      clientId: "com.example.home.signin",
      appleKey: { teamId: "A1B2C3D4E5", keyId: "K9L8M7N6P5" },
      clientSecret: applePrivateKey,
      enabled: true,
    });
  });

  it("keeps an Apple provider's private key, unless its Key ID changes", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [appleProvider] }),
      [`PUT ${providersUrl}/${appleProvider.id}`]: () => appleProvider,
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Apple" }));
    let dialog = await screen.findByRole("dialog", { name: "Edit Apple" });
    expect(within(dialog).getByLabelText("Team ID")).toHaveValue("A1B2C3D4E5");
    expect(within(dialog).getByLabelText("Team ID")).toBeEnabled();
    expect(within(dialog).getByLabelText("Key ID")).toHaveValue("K9L8M7N6P5");
    const privateKey = within(dialog).getByLabelText("Private key");
    expect(privateKey).toHaveValue("");
    expect(privateKey).toHaveAccessibleDescription(
      "A private key is set. Leave this empty to keep it, unless the Key ID changes.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Apple saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "Apple",
      clientId: appleProvider.clientId,
      enabled: true,
    });

    await user.click(screen.getByRole("button", { name: "Edit Apple" }));
    dialog = await screen.findByRole("dialog", { name: "Edit Apple" });
    const keyId = within(dialog).getByLabelText("Key ID");
    await user.clear(keyId);
    await user.type(keyId, "Q1R2S3T4U5");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByLabelText("Private key")).toHaveAccessibleDescription(
      "A new Key ID needs its private key. Choose the key's .p8 file, or paste its contents.",
    );
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);

    await user.click(within(dialog).getByLabelText("Private key"));
    await user.paste("not a key");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByLabelText("Private key")).toHaveAccessibleDescription(
      "Paste the whole .p8 file, from -----BEGIN PRIVATE KEY----- to -----END PRIVATE KEY-----.",
    );

    await user.clear(within(dialog).getByLabelText("Private key"));
    await user.paste(applePrivateKey);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => {
      expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
    });
    expect(calls.filter((call) => call.method === "PUT").at(-1)?.body).toEqual({
      name: "Apple",
      clientId: appleProvider.clientId,
      enabled: true,
      appleKey: { teamId: "A1B2C3D4E5", keyId: "Q1R2S3T4U5" },
      clientSecret: applePrivateKey,
    });
  });

  it("locks an Apple provider's Team ID while sign-ins are linked, and says when the server kept it", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({
        ...providerSettings,
        providers: [
          appleProvider,
          { ...appleProvider, id: newProviderId, name: "Apple (linked)", linkCount: 1 },
        ],
      }),
      // A sign-in was linked to it since the page loaded.
      [`PUT ${providersUrl}/${appleProvider.id}`]: () => problem(problemTypes.ssoTeamIdLocked, 409),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Apple (linked)" }));
    let dialog = await screen.findByRole("dialog", { name: "Edit Apple (linked)" });
    let teamId = within(dialog).getByLabelText("Team ID");
    expect(teamId).toBeDisabled();
    expect(teamId).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its Team ID can't change.",
    );
    // An Apple provider's subjects belong to the team, not the Services ID.
    expect(within(dialog).getByLabelText("Services ID")).toBeEnabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Edit Apple" }));
    dialog = await screen.findByRole("dialog", { name: "Edit Apple" });
    teamId = within(dialog).getByLabelText("Team ID");
    await user.clear(teamId);
    await user.type(teamId, "Z9Y8X7W6V5");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => {
      expect(teamId).toHaveAttribute("aria-invalid", "true");
    });
    expect(teamId).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its Team ID can't change.",
    );
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("keeps the stored secret when the field is left empty, and turns a provider off", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`PUT ${providersUrl}/${google.id}`]: () => ({ ...googleProvider, enabled: false }),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Google" });
    expect(within(dialog).getByText(googleProvider.redirectUri)).toBeVisible();
    expect(within(dialog).queryByRole("radiogroup")).toBeNull();
    expect(within(dialog).getByText("A provider's kind can't change.")).toBeVisible();
    const secret = within(dialog).getByLabelText("Client secret");
    expect(secret).toHaveValue("");
    expect(secret).toHaveAccessibleDescription("A secret is set. Leave this empty to keep it.");
    const clientId = within(dialog).getByLabelText("Client ID");
    await user.clear(clientId);
    await user.type(clientId, "new-client");
    await user.click(within(dialog).getByRole("switch", { name: "Enabled" }));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Google saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "Google",
      clientId: "new-client",
      enabled: false,
    });
  });

  it("turns Remove off while sign-ins are linked, saying why", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Google" });
    const remove = within(dialog).getByRole("button", { name: "Remove" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(
      "2 sign-ins are linked to it, so it can't be removed. Turn off Enabled instead.",
    );
  });

  it("keeps the issuer of a provider with linked sign-ins, and says so when the server does", async () => {
    const linked: SsoProvider = { ...authentik, linkCount: 1 };
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => ({ ...providerSettings, providers: [linked] }),
      [`PUT ${providersUrl}/${authentik.id}`]: () => problem(problemTypes.ssoIssuerLocked, 409),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Authentik" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Authentik" });
    const issuer = within(dialog).getByLabelText("Issuer URL");
    expect(issuer).toBeDisabled();
    expect(issuer).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its issuer can't change.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => {
      expect(issuer).toHaveAttribute("aria-invalid", "true");
    });
    expect(issuer).toHaveAccessibleDescription(
      "Sign-ins are linked to it, so its issuer can't change.",
    );
  });

  it("removes a provider once confirmed, and says why the server kept one in use", async () => {
    let linkedSince = true;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      [`DELETE ${providersUrl}/${authentik.id}`]: () => {
        if (!linkedSince) return noContent();
        // A sign-in was linked to it since the page loaded.
        linkedSince = false;
        return problem(problemTypes.ssoProviderInUse, 409);
      },
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Authentik" }));
    const edit = await screen.findByRole("dialog", { name: "Edit Authentik" });
    await user.click(within(edit).getByRole("button", { name: "Remove" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove Authentik?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove provider" }));
    expect(
      await within(confirm).findByText(
        "Sign-ins are linked to it, so it can't be removed. Turn off Enabled instead.",
      ),
    ).toBeVisible();

    await user.click(within(confirm).getByRole("button", { name: "Remove provider" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Authentik removed.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(2);
  });

  it("asks for a recent sign-in first, and says a change needs one when the admin cancels", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${providersUrl}`]: () => providerSettings,
      "GET /api/v1/account/sign-in-methods": () => withPassword,
      [`PUT ${providersUrl}/${google.id}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Edit Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Google" });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(
      await within(dialog).findByText("Confirm it's you to change the providers."),
    ).toBeVisible();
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

  it("leads an admin to Settings › Sign-in while no provider is enabled", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => withPassword,
      "GET /api/v1/sso/providers": () => ({ providers: [] }),
      "GET /api/v1/settings/security": () => ({
        auditRetentionDays: 90,
        signInFailuresPerMinute: 5,
        signInFailuresPerHour: 20,
      }),
    });
    const { user, router } = renderApp("/account/sign-in-methods");

    const section = await screen.findByRole("region", { name: "Linked sign-ins" });
    expect(await within(section).findByText("No sign-in providers yet")).toBeVisible();
    expect(
      within(section).getByText(/^Set up Google, GitHub, Facebook, Microsoft, Apple or your own/),
    ).toBeVisible();
    await user.click(within(section).getByRole("link", { name: "Set up a provider" }));

    expect(router.state.location.pathname).toBe("/settings/sign-in");
  });

  it("tells a member who isn't an admin to ask one while no provider is enabled", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => withPassword,
      "GET /api/v1/sso/providers": () => ({ providers: [] }),
    });
    renderApp("/account/sign-in-methods");

    const section = await screen.findByRole("region", { name: "Linked sign-ins" });
    expect(
      await within(section).findByText(/^Ask an admin to set up Google or another provider\./),
    ).toBeVisible();
    expect(within(section).queryByRole("link")).toBeNull();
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

    await user.click(await screen.findByRole("button", { name: "Edit Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Google" });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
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
