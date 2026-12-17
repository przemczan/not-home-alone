import { describe, expect, it } from "vitest";
import { NotificationTextRenderer } from "./notification-text.ts";
import { PUSH_BODY_MAX_LENGTH, PUSH_TITLE_MAX_LENGTH } from "./web-push/web-push-channel.ts";

const pushLimits = { titleMaxLength: PUSH_TITLE_MAX_LENGTH, bodyMaxLength: PUSH_BODY_MAX_LENGTH };

const adminReset = {
  namespace: "notifications",
  titleKey: "admin-reset.title",
  bodyKey: "admin-reset.body",
  params: { adminName: "Ola <Nowak> & co" },
};

describe("NotificationTextRenderer", () => {
  const renderer = new NotificationTextRenderer("en");

  it("renders the title and body in English with the params, never escaping them", () => {
    expect(renderer.render(adminReset, "en")).toEqual({
      title: "An admin was reset",
      body: "Ola <Nowak> & co's password and second factor were reset from the server. If you didn't expect this, check the audit log.",
    });
  });

  it("renders them in Polish for a Polish recipient", () => {
    expect(renderer.render(adminReset, "pl")).toEqual({
      title: "Zresetowano konto administratora",
      body: "Hasło i drugi składnik konta Ola <Nowak> & co zresetowano z serwera. Jeśli to nie było zaplanowane, sprawdź dziennik zdarzeń.",
    });
  });

  it("renders a title from another namespace, such as a module's, with its params", () => {
    const welcome = {
      namespace: "accounts",
      titleKey: "setup.member.title",
      bodyKey: null,
      params: { displayName: "Ola" },
    };
    expect(renderer.render(welcome, "en").title).toBe("Welcome, Ola");
    expect(renderer.render(welcome, "pl").title).toBe("Witaj, Ola");
  });

  it.each([
    ["en", 1, "Ann sent a file"],
    ["en", 3, "Ann sent 3 files"],
    ["pl", 1, "Ann wysyła plik"],
    ["pl", 3, "Ann wysyła 3 pliki"],
    ["pl", 5, "Ann wysyła 5 plików"],
  ] as const)(
    "renders the body a notification chose over its type's, in %s for %i files",
    (language, count, body) => {
      const files = {
        namespace: "chat",
        titleKey: "notifications.roomMessage.title",
        bodyKey: "notifications.newFiles",
        params: { context: "general", conversation: "", author: "Ann", count },
      };
      expect(renderer.render(files, language).body).toBe(body);
    },
  );

  it("answers an empty body for a notification with a title alone", () => {
    expect(renderer.render({ ...adminReset, bodyKey: null }, "pl")).toEqual({
      title: "Zresetowano konto administratora",
      body: "",
    });
  });

  it("cuts a long title and body to the limits given, an ellipsis last", () => {
    const longName = "x".repeat(400);
    const text = renderer.render(
      {
        namespace: "accounts",
        titleKey: "setup.member.title",
        bodyKey: "members.link.body",
        params: { displayName: longName, expiresAt: "1 May" },
      },
      "en",
      pushLimits,
    );

    expect(Array.from(text.title)).toHaveLength(PUSH_TITLE_MAX_LENGTH);
    expect(PUSH_TITLE_MAX_LENGTH).toBe(120);
    expect(text.title).toBe(`Welcome, ${"x".repeat(110)}…`);
    expect(Array.from(text.body)).toHaveLength(PUSH_BODY_MAX_LENGTH);
    expect(PUSH_BODY_MAX_LENGTH).toBe(240);
    expect(text.body).toBe(`Hand this link to ${"x".repeat(221)}…`);
  });

  it("keeps a text exactly at the limit whole", () => {
    // "Welcome, " is 9 characters.
    const title = renderer.render(
      {
        namespace: "accounts",
        titleKey: "setup.member.title",
        bodyKey: null,
        params: { displayName: "y".repeat(111) },
      },
      "en",
      pushLimits,
    ).title;
    expect(title).toBe(`Welcome, ${"y".repeat(111)}`);
  });

  it("never cuts a character made of two code units in half", () => {
    const title = renderer.render(
      {
        namespace: "accounts",
        titleKey: "setup.member.title",
        bodyKey: null,
        params: { displayName: "🏠".repeat(200) },
      },
      "en",
      pushLimits,
    ).title;
    expect(title).toBe(`Welcome, ${"🏠".repeat(110)}…`);
  });

  it("cuts only the title when only a title limit is given", () => {
    const text = renderer.render(
      {
        namespace: "accounts",
        titleKey: "setup.member.title",
        bodyKey: "members.link.body",
        params: { displayName: "z".repeat(300), expiresAt: "1 May" },
      },
      "en",
      { titleMaxLength: 20 },
    );
    expect(text.title).toBe(`Welcome, ${"z".repeat(10)}…`);
    expect(text.body).toContain("z".repeat(300));
  });

  it("never cuts a text when no limit is given", () => {
    const longName = "w".repeat(400);
    const text = renderer.render(
      {
        namespace: "accounts",
        titleKey: "setup.member.title",
        bodyKey: "members.link.body",
        params: { displayName: longName, expiresAt: "1 May" },
      },
      "en",
    );
    expect(text.title).toBe(`Welcome, ${longName}`);
    expect(text.body).toContain(longName);
    expect(text.body).not.toContain("…");
  });

  it("renders one text of a namespace with its params, such as a type's name", () => {
    expect(renderer.text("accounts", "setup.member.title", "pl", { displayName: "Ola" })).toBe(
      "Witaj, Ola",
    );
    expect(renderer.text("notifications", "admin-reset.title", "en")).toBe("An admin was reset");
  });
});
