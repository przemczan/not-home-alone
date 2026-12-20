import {
  memberProfileChangeSchema,
  ownProfileChangeSchema,
  problemTypes,
  profileRoutes,
  type Member,
  type OwnProfileChange,
  type Profile,
  type SignInMethod,
  type SignInMethods,
  type SsoLink,
} from "@nothomealone/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi, type ApiRoutes } from "./test-app.tsx";

beforeEach(() => {
  // Only the clock: "Turns N" counts from today, and the user events still run on real timers.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 13, 10, 0) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Makes the browser say this device is in `zone`. */
function deviceTimeZone(zone: string) {
  const resolved = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    ...resolved,
    timeZone: zone,
  });
}

const anna: Member = {
  id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
  username: "anna",
  displayName: "Anna",
  role: "parent",
  isAdmin: true,
  state: "active",
  colour: "teal",
  customColour: null,
  avatarUrl: null,
  birthday: { day: 20, month: 3, year: 1990 },
};
const piotr: Member = {
  id: "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f",
  username: "piotr",
  displayName: "Piotr",
  role: "parent",
  isAdmin: false,
  state: "active",
  colour: "blue",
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
  colour: "pink",
  customColour: null,
  avatarUrl: null,
  birthday: { day: 2, month: 7 },
};

const profileOf = (member: Member, extra: Partial<Profile> = {}): Profile => ({
  ...member,
  email: null,
  pendingEmail: null,
  emailConfirmationAvailable: true,
  language: null,
  timeZone: null,
  ...extra,
});

const asAnna = () =>
  signedInAs({ id: anna.id, colour: anna.colour, customColour: anna.customColour });
const asPiotr = () =>
  signedInAs({ id: piotr.id, username: "piotr", displayName: "Piotr", isAdmin: false });
const asOla = () =>
  signedInAs({ id: ola.id, username: "ola", displayName: "Ola", role: "child", isAdmin: false });

/** The profile with the change the fake server was sent; a field left out stays. */
function changed(profile: Profile, change: OwnProfileChange): Profile {
  return {
    ...profile,
    displayName: change.displayName ?? profile.displayName,
    username: change.username ?? profile.username,
    colour: change.colour ?? profile.colour,
    // A colour of the eight clears the custom one, unless the same change sets it.
    customColour:
      change.customColour === undefined
        ? change.colour === undefined
          ? profile.customColour
          : null
        : change.customColour,
    birthday: change.birthday === undefined ? profile.birthday : change.birthday,
    language: change.language === undefined ? profile.language : change.language,
    timeZone: change.timeZone === undefined ? profile.timeZone : change.timeZone,
  };
}

/** Anna's own profile, kept as the fake server changes it. */
function ownProfileApi(routes: ApiRoutes = {}, start: Profile = profileOf(anna)) {
  let profile = start;
  const calls = stubApi({
    "GET /api/v1/session": () =>
      signedInAs({
        id: profile.id,
        username: profile.username,
        displayName: profile.displayName,
        language: profile.language,
        colour: profile.colour,
        customColour: profile.customColour,
        avatarUrl: profile.avatarUrl,
      }),
    "GET /api/v1/members": () => ({ members: [anna, piotr, ola] }),
    "GET /api/v1/account/profile": () => profile,
    "PATCH /api/v1/account/profile": (call) => {
      profile = changed(profile, ownProfileChangeSchema.parse(call.body));
      return profile;
    },
    ...routes,
  });
  return {
    calls,
    setProfile: (next: Profile) => {
      profile = next;
    },
  };
}

async function openOwnProfile(routes: ApiRoutes = {}, start?: Profile) {
  const api = ownProfileApi(routes, start);
  const app = renderApp("/account/profile");
  expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
  await screen.findByLabelText("Display name");
  return { ...api, ...app };
}

/** jsdom has no colour picker: records that the page asked the browser to open it. */
function stubShowPicker() {
  const showPicker = vi.fn<() => void>();
  Object.defineProperty(HTMLInputElement.prototype, "showPicker", {
    configurable: true,
    value: showPicker,
  });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLInputElement.prototype, "showPicker");
  });
  return showPicker;
}

/** The colour field's hidden `<input type="color">`, which the "Custom colour" radio opens. */
function colourPickerIn(colours: HTMLElement): HTMLInputElement {
  const picker = colours.querySelector<HTMLInputElement>("input[type=color]");
  if (picker === null) throw new Error("No colour picker");
  return picker;
}

/** A card of the profile, by its title: each saves on its own. */
function card(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

/** Saves one card of the profile. */
async function saveCard(user: ReturnType<typeof renderApp>["user"], name: string) {
  await user.click(within(card(name)).getByRole("button", { name: "Save changes" }));
}

describe("the own profile page", () => {
  it("opens from the account menu", async () => {
    ownProfileApi();
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(await screen.findByRole("menuitem", { name: "Profile" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/profile");
    // Each part saves on its own, in its own card.
    for (const name of ["Photo", "Details", "Language and time zone", "Email"]) {
      expect(await screen.findByRole("region", { name })).toBeVisible();
    }
  });

  it("saves the changed name, username, colour and birthday", async () => {
    const { calls, user } = await openOwnProfile();

    const colours = screen.getByRole("radiogroup", { name: "Colour" });
    expect(
      within(colours)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("value")),
    ).toEqual(["red", "orange", "yellow", "green", "teal", "blue", "violet", "pink", "custom"]);
    for (const name of ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Violet", "Pink"]) {
      expect(within(colours).getByRole("radio", { name })).toBeVisible();
    }
    expect(within(colours).getByRole("radio", { name: "Teal" })).toBeChecked();

    const displayName = screen.getByLabelText("Display name");
    await user.clear(displayName);
    await user.type(displayName, "Anna K");
    const username = screen.getByLabelText("Username");
    await user.clear(username);
    await user.type(username, "anka");
    await user.click(within(colours).getByRole("radio", { name: "Violet" }));

    // Anna's birthday is 20 March 1990: at the next one, in 2027, she turns 37.
    expect(screen.getByText("Turns 37")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Day"), "13");
    await user.selectOptions(screen.getByLabelText("Month"), "December");
    const year = screen.getByLabelText("Year (optional)");
    await user.clear(year);
    await user.type(year, "2016");
    // A birthday today is the next one.
    expect(screen.getByText("Turns 10")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Day"), "12");
    expect(screen.getByText("Turns 11")).toBeVisible();

    await saveCard(user, "Details");

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Changes saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      displayName: "Anna K",
      username: "anka",
      colour: "violet",
      birthday: { day: 12, month: 12, year: 2016 },
    });
    // The session is asked again, so the header shows the new name.
    expect(await screen.findByRole("button", { name: "Account: Anna K" })).toBeVisible();
  });

  it("saves a custom colour picked in the browser's colour picker", async () => {
    const showPicker = stubShowPicker();
    const { calls, user } = await openOwnProfile();

    const colours = screen.getByRole("radiogroup", { name: "Colour" });
    const custom = within(colours).getByRole("radio", { name: "Custom colour" });
    expect(custom).not.toBeChecked();
    await user.click(custom);
    expect(showPicker).toHaveBeenCalledOnce();
    // Nothing is picked yet, so the colour stays.
    expect(within(colours).getByRole("radio", { name: "Teal" })).toBeChecked();

    fireEvent.change(colourPickerIn(colours), { target: { value: "#3a7bd5" } });
    expect(custom).toBeChecked();
    expect(within(colours).getByRole("radio", { name: "Teal" })).not.toBeChecked();
    await saveCard(user, "Details");

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
        customColour: "#3a7bd5",
      });
    });
  });

  it("shows a custom colour checked, and takes it back after trying one of the eight", async () => {
    stubShowPicker();
    const { calls, user } = await openOwnProfile(
      {},
      profileOf(anna, { colour: "teal", customColour: "#3a7bd5" }),
    );

    const colours = screen.getByRole("radiogroup", { name: "Colour" });
    const custom = within(colours).getByRole("radio", { name: "Custom colour" });
    expect(custom).toBeChecked();
    expect(colourPickerIn(colours)).toHaveValue("#3a7bd5");

    await user.click(within(colours).getByRole("radio", { name: "Violet" }));
    expect(custom).not.toBeChecked();
    await user.click(custom);
    expect(custom).toBeChecked();
    await saveCard(user, "Details");

    // Back to the colour saved: nothing changed.
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });

  it("goes back to one of the eight from a custom colour", async () => {
    const { calls, user } = await openOwnProfile(
      {},
      profileOf(anna, { colour: "teal", customColour: "#3a7bd5" }),
    );

    const colours = screen.getByRole("radiogroup", { name: "Colour" });
    await user.click(within(colours).getByRole("radio", { name: "Violet" }));
    await saveCard(user, "Details");

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ colour: "violet" });
    });
  });

  it("removes the birthday, and never offers a day the month hasn't", async () => {
    const { calls, user } = await openOwnProfile();

    await user.selectOptions(screen.getByLabelText("Month"), "April");
    const days = within(screen.getByLabelText("Day")).getAllByRole("option");
    expect(days.map((option) => option.textContent)).not.toContain("31");
    expect(days.at(-1)).toHaveTextContent("30");

    // 31 chosen first, then April: the day stays, said not to exist, and nothing is saved.
    await user.selectOptions(screen.getByLabelText("Month"), "March");
    await user.selectOptions(screen.getByLabelText("Day"), "31");
    await user.selectOptions(screen.getByLabelText("Month"), "April");
    expect(screen.getByText("That month has no such day.")).toBeVisible();
    await saveCard(user, "Details");
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);

    await user.selectOptions(screen.getByLabelText("Day"), "—");
    await user.selectOptions(screen.getByLabelText("Month"), "—");
    await user.clear(screen.getByLabelText("Year (optional)"));
    await saveCard(user, "Details");

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ birthday: null });
    });
  });

  it("shows a taken username at its field", async () => {
    const { user } = await openOwnProfile({
      "PATCH /api/v1/account/profile": () => problem(problemTypes.usernameTaken, 409),
    });

    const username = screen.getByLabelText("Username");
    await user.clear(username);
    await user.type(username, "piotr");
    await saveCard(user, "Details");

    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
  });

  it("switches the app's language when the member picks theirs", async () => {
    const { calls, user } = await openOwnProfile();

    const language = screen.getByLabelText("Language");
    expect(language).toHaveDisplayValue("The family's language (English)");
    await user.selectOptions(language, "Polski");
    await saveCard(user, "Language and time zone");

    expect(await screen.findByRole("heading", { name: "Konto", level: 1 })).toBeVisible();
    expect(document.documentElement.lang).toBe("pl");
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ language: "pl" });
  });

  it("follows the family's time zone until the member picks their own", async () => {
    const { calls, user } = await openOwnProfile();

    const timeZone = screen.getByLabelText("Time zone");
    expect(timeZone).toHaveDisplayValue("The family's (Europe/Warsaw)");
    await user.selectOptions(timeZone, "Asia/Tokyo");
    await saveCard(user, "Language and time zone");

    expect(await screen.findByText("Changes saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      timeZone: "Asia/Tokyo",
    });
  });

  it("sends null for the family's time zone", async () => {
    const { calls, user } = await openOwnProfile(
      {},
      profileOf(anna, { timeZone: "Europe/London" }),
    );

    const timeZone = screen.getByLabelText("Time zone");
    expect(timeZone).toHaveDisplayValue("Europe/London");
    await user.selectOptions(timeZone, "The family's (Europe/Warsaw)");
    await saveCard(user, "Language and time zone");

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ timeZone: null });
    });
  });

  it("offers this device's time zone when it differs from the member's", async () => {
    deviceTimeZone("America/New_York");
    const { calls, user } = await openOwnProfile();

    await user.click(
      screen.getByRole("button", { name: "Use this device's zone (America/New York)" }),
    );

    expect(screen.getByLabelText("Time zone")).toHaveDisplayValue("America/New York");
    expect(screen.queryByRole("button", { name: /Use this device's zone/ })).toBeNull();
    await saveCard(user, "Language and time zone");
    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
        timeZone: "America/New_York",
      });
    });
  });

  it("offers no device time zone when the device is in the member's", async () => {
    deviceTimeZone("Europe/Warsaw");
    await openOwnProfile();

    expect(screen.getByLabelText("Time zone")).toHaveDisplayValue("The family's (Europe/Warsaw)");
    expect(screen.queryByRole("button", { name: /Use this device's zone/ })).toBeNull();
  });

  it("asks for the password before saving the email", async () => {
    let confirmed = false;
    const { calls, user } = await openOwnProfile({
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return asAnna();
      },
      "PUT /api/v1/account/email": (call) => {
        if (!confirmed) return problem(problemTypes.recentSignInRequired, 403);
        const { email } = profileRoutes.changeOwnEmail.request.body.parse(call.body);
        return profileOf(anna, {
          pendingEmail:
            email === null ? null : { address: email, linkExpiresAt: "2026-12-14T09:00:00.000Z" },
        });
      },
    });

    expect(within(card("Email")).getByText("No email address")).toBeVisible();
    await user.click(within(card("Email")).getByRole("button", { name: "Add email" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    // Nothing to remove yet.
    expect(within(form).queryByRole("button", { name: "Remove email" })).toBeNull();
    await user.type(within(form).getByLabelText(/Email address/), "Anna@Example.com");
    await user.click(within(form).getByRole("button", { name: "Save email" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "my long password");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(
      await within(card("Email")).findByText(
        "We sent a link to anna@example.com. Open it within 24 hours to confirm the address.",
      ),
    ).toBeVisible();
    const puts = calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(puts.at(-1)?.body).toEqual({ email: "anna@example.com" });
    expect(screen.queryByRole("dialog", { name: "Change your email address" })).toBeNull();
    // Waiting for its link: the confirmed email is still none.
    expect(within(card("Email")).getByText("No email address")).toBeVisible();
    expect(within(card("Email")).getByRole("heading", { name: "anna@example.com" })).toBeVisible();
    expect(within(card("Email")).getByText("Not confirmed")).toBeVisible();
  });

  it("removes the email from its dialog", async () => {
    const { calls, user } = await openOwnProfile(
      { "PUT /api/v1/account/email": () => profileOf(anna) },
      profileOf(anna, { email: "anna@example.com" }),
    );

    await user.click(within(card("Email")).getByRole("button", { name: "Change" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    expect(within(form).getByLabelText(/Email address/)).toHaveValue("anna@example.com");
    await user.click(within(form).getByRole("button", { name: "Remove email" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Email removed.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ email: null });
    expect(await within(card("Email")).findByText("No email address")).toBeVisible();
  });

  it("says when another member uses the email", async () => {
    const { user } = await openOwnProfile({
      "PUT /api/v1/account/email": () => problem(problemTypes.emailTaken, 409),
    });

    await user.click(within(card("Email")).getByRole("button", { name: "Add email" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    await user.type(within(form).getByLabelText(/Email address/), "piotr@example.com");
    await user.click(within(form).getByRole("button", { name: "Save email" }));

    expect(
      await within(form).findByText("Another member uses that email. Enter another."),
    ).toBeVisible();
    expect(within(form).getByLabelText(/Email address/)).toHaveAttribute("aria-invalid", "true");
  });

  it("uploads a photo over tus, then makes it the avatar", async () => {
    const fileId = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
    const { calls, user } = await openOwnProfile({
      "POST /api/v1/uploads": () =>
        new Response(null, { status: 201, headers: { Location: "/api/v1/uploads/up-1" } }),
      "PATCH /api/v1/uploads/up-1": () =>
        new Response(null, {
          status: 204,
          headers: { "Upload-Offset": "4", "Upload-File-Id": fileId },
        }),
      "PUT /api/v1/account/avatar": () => profileOf(anna, { avatarUrl: `/api/v1/files/${fileId}` }),
    });
    expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();

    const photo = new File(["abcd"], "me.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Photo file"), photo);

    expect(await screen.findByRole("button", { name: "Remove photo" })).toBeVisible();
    const create = calls.find((call) => call.path === "/api/v1/uploads");
    expect(create?.method).toBe("POST");
    expect(create?.headers.get("Tus-Resumable")).toBe("1.0.0");
    expect(create?.headers.get("Upload-Length")).toBe("4");
    expect(create?.headers.get("Upload-Metadata")).toBe(
      `filename ${btoa("me.png")},filetype ${btoa("image/png")}`,
    );
    const append = calls.find((call) => call.path === "/api/v1/uploads/up-1");
    expect(append?.method).toBe("PATCH");
    expect(append?.headers.get("Upload-Offset")).toBe("0");
    expect(append?.headers.get("Content-Type")).toBe("application/offset+octet-stream");
    expect(calls.find((call) => call.path === "/api/v1/account/avatar")?.body).toEqual({
      fileId,
    });
  });

  it("says why a photo can't become the avatar", async () => {
    const { user } = await openOwnProfile({
      "POST /api/v1/uploads": () =>
        new Response(null, { status: 201, headers: { Location: "/api/v1/uploads/up-2" } }),
      "PATCH /api/v1/uploads/up-2": () =>
        new Response(null, {
          status: 204,
          headers: { "Upload-File-Id": "8d2f3e4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a" },
        }),
      "PUT /api/v1/account/avatar": () =>
        problem(problemTypes.avatarUnusable, 422, { reasons: ["too-many-pixels"] }),
    });

    await user.upload(
      screen.getByLabelText("Photo file"),
      new File(["abcd"], "huge.jpg", { type: "image/jpeg" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The photo is too large. Choose one of at most 40 megapixels.",
    );
  });

  it("removes the photo", async () => {
    const withPhoto = profileOf(anna, {
      avatarUrl: "/api/v1/files/7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
    });
    const { calls, user } = await openOwnProfile(
      { "DELETE /api/v1/account/avatar": () => profileOf(anna) },
      withPhoto,
    );

    await user.click(await screen.findByRole("button", { name: "Remove photo" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
    });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });
});

/** The sign-in methods: a password and the given linked sign-ins. */
function signInMethods(links: readonly SsoLink[]) {
  return {
    methods: [
      { kind: "password" },
      ...links.map((link) => ({ kind: "sso", link }) satisfies SignInMethod),
    ],
    secondFactors: [],
    recoveryCodesLeft: 0,
    secondFactorRequired: false,
    secondStepRequired: false,
  } satisfies SignInMethods;
}

/** A linked Google sign-in whose verified email is anna@gmail.com, but for `extra`. */
function ssoLink(extra: Partial<SsoLink>): SsoLink {
  return {
    id: "8b3e5c4d-6f7a-4b8c-8d9e-1f2a3b4c5d6e",
    providerId: "9c4f6d5e-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
    providerKind: "google",
    providerName: "Google",
    providerEnabled: true,
    email: "anna@gmail.com",
    emailVerified: true,
    createdAt: "2026-12-01T08:00:00.000Z",
    lastUsedAt: null,
    ...extra,
  };
}

describe("confirming the own email", () => {
  const linkExpiresAt = "2026-12-14T09:00:00.000Z";

  it("shows the confirmed email alone, with nothing to confirm", async () => {
    await openOwnProfile({}, profileOf(anna, { email: "anna@example.com" }));

    const email = card("Email");
    expect(within(email).getByText("anna@example.com")).toBeVisible();
    expect(within(email).queryByText("Not confirmed")).toBeNull();
    expect(within(email).queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(within(email).queryByRole("button", { name: "Send again" })).toBeNull();
  });

  it("sends a waiting email's link again, or cancels it for the confirmed one", async () => {
    const { calls, user } = await openOwnProfile(
      {
        "POST /api/v1/account/email/confirmation": () =>
          profileOf(anna, {
            email: "anna@example.com",
            pendingEmail: {
              address: "anna@new.example",
              linkExpiresAt: "2026-12-14T11:00:00.000Z",
            },
          }),
        "PUT /api/v1/account/email": () => profileOf(anna, { email: "anna@example.com" }),
      },
      profileOf(anna, {
        email: "anna@example.com",
        pendingEmail: { address: "anna@new.example", linkExpiresAt },
      }),
    );

    const email = card("Email");
    expect(within(email).getByText("anna@example.com")).toBeVisible();
    expect(within(email).getByRole("heading", { name: "anna@new.example" })).toBeVisible();
    expect(within(email).getByText("Not confirmed")).toBeVisible();
    expect(within(email).getByText(/^We sent a link to it\. It works until .*2026/)).toBeVisible();
    expect(within(email).queryByRole("button", { name: "Confirm" })).toBeNull();

    await user.click(within(email).getByRole("button", { name: "Send again" }));
    expect(
      await within(email).findByText(
        "We sent a link to anna@new.example. Open it within 24 hours to confirm the address.",
      ),
    ).toBeVisible();
    expect(calls.filter((call) => call.path === "/api/v1/account/email/confirmation")).toHaveLength(
      1,
    );

    await user.click(within(email).getByRole("button", { name: "Cancel" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Unconfirmed address removed.")).toBeVisible();
    // The confirmed email typed again drops the waiting one.
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      email: "anna@example.com",
    });
    await waitFor(() => {
      expect(within(email).queryByText("Not confirmed")).toBeNull();
    });
  });

  it("confirms a waiting email no link went to, and says when the mail server didn't take it", async () => {
    const { calls, user } = await openOwnProfile(
      {
        "POST /api/v1/account/email/confirmation": () =>
          problem(problemTypes.emailSendingFailed, 502, { reasons: ["rejected"] }),
        "PUT /api/v1/account/email": () => profileOf(anna),
      },
      profileOf(anna, { pendingEmail: { address: "anna@new.example", linkExpiresAt: null } }),
    );

    const email = card("Email");
    expect(within(email).getByText("No email address")).toBeVisible();
    expect(
      within(email).getByText("Waiting to be confirmed. Nothing is sent to it until then."),
    ).toBeVisible();
    expect(within(email).queryByRole("button", { name: "Send again" })).toBeNull();

    await user.click(within(email).getByRole("button", { name: "Confirm" }));
    expect(
      await within(email).findByText(
        "The mail server didn't take the link to anna@new.example. Try Send again later.",
      ),
    ).toBeVisible();

    // Without a confirmed email, Cancel removes the waiting one.
    await user.click(within(email).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ email: null });
    });
  });

  it("can't confirm while no mail server is set, and says an admin sets one up", async () => {
    await openOwnProfile(
      {},
      profileOf(anna, {
        emailConfirmationAvailable: false,
        pendingEmail: { address: "anna@new.example", linkExpiresAt: null },
      }),
    );

    const email = card("Email");
    const confirm = within(email).getByRole("button", { name: "Confirm" });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(
      "An admin must set up email in Settings › Email before an address can be confirmed.",
    );
    expect(within(email).getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("says a saved email can't be confirmed until a mail server is set", async () => {
    const { user } = await openOwnProfile(
      {
        "PUT /api/v1/account/email": () =>
          profileOf(anna, {
            emailConfirmationAvailable: false,
            pendingEmail: { address: "anna@example.com", linkExpiresAt: null },
          }),
      },
      profileOf(anna, { emailConfirmationAvailable: false }),
    );

    await user.click(within(card("Email")).getByRole("button", { name: "Add email" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    await user.type(within(form).getByLabelText(/Email address/), "anna@example.com");
    await user.click(within(form).getByRole("button", { name: "Save email" }));

    expect(
      await within(card("Email")).findByText(
        "anna@example.com can't be confirmed until an admin sets up email in Settings › Email. Until then, nothing is sent to it.",
      ),
    ).toBeVisible();
  });

  it("keeps a saved email waiting when the mail server didn't take its link", async () => {
    let profile = profileOf(anna);
    const { user } = await openOwnProfile({
      "GET /api/v1/account/profile": () => profile,
      "PUT /api/v1/account/email": () => {
        profile = profileOf(anna, {
          pendingEmail: { address: "anna@example.com", linkExpiresAt },
        });
        return problem(problemTypes.emailSendingFailed, 502, { reasons: ["connection-failed"] });
      },
    });

    await user.click(within(card("Email")).getByRole("button", { name: "Add email" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    await user.type(within(form).getByLabelText(/Email address/), "anna@example.com");
    await user.click(within(form).getByRole("button", { name: "Save email" }));

    expect(
      await within(card("Email")).findByText(
        "The mail server didn't take the link to anna@example.com. Try Send again later.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Change your email address" })).toBeNull();
    expect(
      await within(card("Email")).findByRole("heading", { name: "anna@example.com" }),
    ).toBeVisible();
  });

  it("says when too many links went out", async () => {
    const { user } = await openOwnProfile({
      "PUT /api/v1/account/email": () => problem(problemTypes.rateLimited, 429),
    });

    await user.click(within(card("Email")).getByRole("button", { name: "Add email" }));
    const form = await screen.findByRole("dialog", { name: "Change your email address" });
    await user.type(within(form).getByLabelText(/Email address/), "anna@example.com");
    await user.click(within(form).getByRole("button", { name: "Save email" }));

    expect(
      await within(form).findByText(
        "Too many confirmation links in an hour. Wait a while and try again.",
      ),
    ).toBeVisible();
  });

  it("offers a linked account's verified email, after the password", async () => {
    let confirmed = false;
    const google = ssoLink({});
    const { calls, user } = await openOwnProfile(
      {
        "GET /api/v1/account/sign-in-methods": () =>
          signInMethods([
            google,
            // Not verified, and the confirmed one: neither is offered.
            ssoLink({
              id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
              providerName: "Work",
              providerKind: "oidc",
              email: "anna@work.example",
              emailVerified: false,
            }),
            ssoLink({
              id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
              providerName: "GitHub",
              providerKind: "github",
              email: "anna@example.com",
            }),
          ]),
        "POST /api/v1/session/confirm": () => {
          confirmed = true;
          return asAnna();
        },
        "PUT /api/v1/account/email/linked": () =>
          confirmed
            ? profileOf(anna, { email: "anna@gmail.com" })
            : problem(problemTypes.recentSignInRequired, 403),
      },
      profileOf(anna, { email: "anna@example.com" }),
    );

    const email = card("Email");
    const use = await within(email).findByRole("button", {
      name: "Use anna@gmail.com from Google",
    });
    expect(
      within(email).getByText("Google says this address is verified, so it needs no link."),
    ).toBeVisible();
    expect(within(email).queryByRole("button", { name: /anna@work\.example/ })).toBeNull();
    expect(within(email).queryByRole("button", { name: /from GitHub/ })).toBeNull();

    await user.click(use);
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "my long password");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(
      await within(notifications).findByText("anna@gmail.com is now your email."),
    ).toBeVisible();
    expect(
      calls.filter((call) => call.path === "/api/v1/account/email/linked").at(-1)?.body,
    ).toEqual({ ssoLinkId: google.id });
  });
});

describe("deleting the own account", () => {
  it("deletes a Parent's account once confirmed, then signs this device out", async () => {
    let deleted = false;
    const { calls, user, router, queryClient } = await openOwnProfile({
      "GET /api/v1/session": () => (deleted ? signedOut() : asPiotr()),
      "DELETE /api/v1/account": () => {
        deleted = true;
        return new Response(null, { status: 204 });
      },
    });

    expect(screen.getByRole("heading", { name: "Delete account" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Delete my account" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete your account?" });
    expect(dialog).toHaveTextContent("Shared items, chat messages and history stay");
    await user.click(within(dialog).getByRole("button", { name: "Delete my account" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/sign-in");
    });
    expect(queryClient.getQueryData(["session"])).toEqual(signedOut());
    expect(queryClient.getQueryData(["members"])).toBeUndefined();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      "/api/v1/account",
    ]);
  });

  it("says the last admin can't leave", async () => {
    const { user } = await openOwnProfile({
      "DELETE /api/v1/account": () => problem(problemTypes.lastAdmin, 409),
    });

    await user.click(screen.getByRole("button", { name: "Delete my account" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete your account?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete my account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You're the family's last admin, so you can't delete your account. Make another Parent an admin first.",
    );
  });

  it("isn't there for a Child", async () => {
    await openOwnProfile({ "GET /api/v1/session": asOla }, profileOf(ola));

    expect(screen.queryByRole("heading", { name: "Delete account" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete my account" })).toBeNull();
  });
});

function familyApi(routes: ApiRoutes = {}) {
  return stubApi({
    "GET /api/v1/members": () => ({ members: [anna, piotr, ola] }),
    "GET /api/v1/invitations": () => ({ invitations: [] }),
    [`GET /api/v1/members/${ola.id}/profile`]: () => profileOf(ola),
    [`GET /api/v1/members/${piotr.id}/profile`]: () => profileOf(piotr),
    ...routes,
  });
}

describe("the Profile section of a member's page", () => {
  it("lets a Parent change a Child's profile, without their email and language", async () => {
    const calls = familyApi({
      "GET /api/v1/session": asPiotr,
      [`PATCH /api/v1/members/${ola.id}/profile`]: (call) =>
        changed(profileOf(ola), memberProfileChangeSchema.parse(call.body)),
    });
    const { user } = renderApp(`/members/${ola.id}`);

    expect(await screen.findByRole("tab", { name: "Profile" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const colours = await screen.findByRole("radiogroup", { name: "Colour" });
    expect(within(colours).getByRole("radio", { name: "Pink" })).toBeChecked();
    // Only the details: the email, language and time zone are the member's own to change.
    expect(screen.queryByRole("region", { name: "Email" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Language and time zone" })).toBeNull();
    expect(screen.queryByLabelText("Language")).toBeNull();
    expect(screen.queryByLabelText("Time zone")).toBeNull();

    await user.click(within(colours).getByRole("radio", { name: "Green" }));
    await user.type(screen.getByLabelText("Year (optional)"), "2015");
    expect(screen.getByText("Turns 12")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
        colour: "green",
        birthday: { day: 2, month: 7, year: 2015 },
      });
    });
  });

  it("isn't there for a Parent on another Parent", async () => {
    const calls = familyApi({ "GET /api/v1/session": asPiotr });
    renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "Profile" })).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/profile"))).toBe(false);
  });

  it("isn't there for a Child, on anyone", async () => {
    familyApi({ "GET /api/v1/session": asOla });
    const { router } = renderApp(`/members/${piotr.id}`);

    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "Profile" })).toBeNull();

    await router.navigate({ to: "/members/$memberId", params: { memberId: ola.id } });
    expect(await screen.findByRole("heading", { name: "Ola", level: 1 })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "Profile" })).toBeNull();
  });

  it("shows the birthday to every member, with the age when the year is known", async () => {
    familyApi({ "GET /api/v1/session": asOla });
    const { router } = renderApp(`/members/${anna.id}`);

    expect(await screen.findByRole("heading", { name: "Anna", level: 1 })).toBeVisible();
    const birthday = screen.getByText("March 20 · Turns 37");
    expect(birthday).toBeVisible();
    expect(birthday).toHaveTextContent("Birthday: March 20 · Turns 37");

    await router.navigate({ to: "/members/$memberId", params: { memberId: ola.id } });
    expect(await screen.findByRole("heading", { name: "Ola", level: 1 })).toBeVisible();
    expect(screen.getByText("July 2")).toBeVisible();

    await router.navigate({ to: "/members/$memberId", params: { memberId: piotr.id } });
    expect(await screen.findByRole("heading", { name: "Piotr", level: 1 })).toBeVisible();
    expect(screen.queryByText(/^Birthday/)).toBeNull();
  });
});
