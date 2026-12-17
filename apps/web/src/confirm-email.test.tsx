import { problemTypes } from "@nothomealone/contracts";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const noContent = () => new Response(null, { status: 204 });

/** Opens the page by a confirmation link, with the server answering its token as `confirm` does. */
function openLink(confirm: () => unknown, signedIn = false) {
  window.history.replaceState(null, "", "/confirm-email#confirm-token");
  const calls = stubApi({
    "GET /api/v1/session": () => (signedIn ? signedInAs() : signedOut()),
    "POST /api/v1/email-confirmations": confirm,
  });
  const app = renderApp("/confirm-email");
  return { calls, ...app };
}

describe("opening an email confirmation link", () => {
  it("takes the token off the address, confirms the email once, and leads to sign-in", async () => {
    const { calls } = openLink(noContent);

    expect(await screen.findByRole("heading", { level: 1, name: "Email confirmed" })).toBeVisible();
    expect(
      screen.getByText(
        "Your email address is confirmed. From now on, NotHomeAlone sends your emails to it.",
      ),
    ).toBeVisible();
    expect(window.location.hash).toBe("");
    const posts = calls.filter((call) => call.path === "/api/v1/email-confirmations");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({ token: "confirm-token" });
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  });

  it("leads a signed-in member to their profile", async () => {
    openLink(noContent, true);

    expect(await screen.findByRole("heading", { level: 1, name: "Email confirmed" })).toBeVisible();
    expect(await screen.findByRole("link", { name: "Go to your profile" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
  });

  it("says an expired link works no more, and where to send a new one", async () => {
    openLink(() => problem(problemTypes.emailConfirmationInvalid, 400, { reasons: ["expired"] }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "This link has expired" }),
    ).toBeVisible();
    expect(
      screen.getByText("A link works for 24 hours. Send a new one from Account › Profile."),
    ).toBeVisible();
  });

  it("says a used link works only once", async () => {
    openLink(() => problem(problemTypes.emailConfirmationInvalid, 400, { reasons: ["used"] }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "This link was already used" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Each link works once. If your address still isn't confirmed, send a new link from Account › Profile.",
      ),
    ).toBeVisible();
  });

  it("says an unknown link doesn't work", async () => {
    openLink(() => problem(problemTypes.emailConfirmationInvalid, 400, { reasons: ["unknown"] }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "This link doesn't work" }),
    ).toBeVisible();
    expect(
      screen.getByText("A newer link may have replaced it. Send a new one from Account › Profile."),
    ).toBeVisible();
  });

  it("says when another member confirmed the email first", async () => {
    openLink(() => problem(problemTypes.emailTaken, 409));

    expect(
      await screen.findByRole("heading", { level: 1, name: "This email is in use" }),
    ).toBeVisible();
  });

  it("tries the same link again after too many attempts", async () => {
    let attempts = 0;
    const { user, calls } = openLink(() => {
      attempts += 1;
      return attempts === 1 ? problem(problemTypes.rateLimited, 429) : noContent();
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Too many attempts" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Email confirmed" })).toBeVisible();
    expect(calls.filter((call) => call.path === "/api/v1/email-confirmations")).toHaveLength(2);
  });

  it("says when the page was opened without a link", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut() });
    renderApp("/confirm-email");

    expect(
      await screen.findByRole("heading", { level: 1, name: "No confirmation link" }),
    ).toBeVisible();
  });
});
