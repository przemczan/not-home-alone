import { describe, expect, it } from "vitest";
import { EmailLayout, EmailLinkError, type EmailContent } from "./email-layout.ts";

const ORIGIN = "https://family.example";

function layout(familyName: string | null = "The Smiths"): EmailLayout {
  return new EmailLayout({ origin: ORIGIN, familyName: () => familyName, fallbackLanguage: "en" });
}

/** The test email, as Settings › Email sends it. */
const testEmail: EmailContent = {
  namespace: "email",
  subjectKey: "test.subject",
  paragraphKeys: ["test.body"],
  footer: { whyKey: "test.why" },
};

/** An email with a button and a footer link; the label keys are any of the namespace's. */
const linkedEmail = (buttonPath: string, footerPath = "/account/notifications"): EmailContent => ({
  ...testEmail,
  button: { labelKey: "test.subject", path: buttonPath },
  footer: { whyKey: "test.why", link: { labelKey: "test.why", path: footerPath } },
});

describe("EmailLayout", () => {
  it("renders an email in English, in plain text and HTML alike", () => {
    const email = layout().render(testEmail, "en");

    expect(email.subject).toBe("Test email from NotHomeAlone");
    for (const part of [email.text, email.html]) {
      expect(part).toContain("The Smiths");
      expect(part).toContain(
        "This is a test email. If you can read it, NotHomeAlone can send email through your mail server.",
      );
      expect(part).toContain("An admin sent it from Settings › Email.");
      expect(part).toContain("Sent by NotHomeAlone at https://family.example.");
    }
    expect(email.html).toContain('<html lang="en">');
    expect(email.text).not.toContain("<");
  });

  it("renders an email in Polish", () => {
    const email = layout().render(testEmail, "pl");

    expect(email.subject).toBe("Testowy e-mail z NotHomeAlone");
    for (const part of [email.text, email.html]) {
      expect(part).toContain(
        "To jest testowy e-mail. Jeśli go czytasz, NotHomeAlone może wysyłać e-maile przez Twój serwer poczty.",
      );
      expect(part).toContain("Administrator wysłał go z Ustawień › E-mail.");
      expect(part).toContain("Wysłane przez NotHomeAlone z https://family.example.");
    }
    expect(email.html).toContain('<html lang="pl">');
  });

  it("heads an email with the family's name, or the app's name when it has none", () => {
    expect(layout("The Smiths").render(testEmail, "en").text.split("\n")[0]).toBe("The Smiths");
    const unnamed = layout(null).render(testEmail, "en");
    expect(unnamed.text.split("\n")[0]).toBe("NotHomeAlone");
    expect(unnamed.html).toMatch(/font-weight:600">NotHomeAlone<\/td>/);
  });

  it("escapes every value in the HTML part, and keeps it plain in the text part", () => {
    const value = `<script>alert("x")</script> & 'quoted'`;
    const email = layout(`<b>Smith & "Sons"</b>`).render(
      { ...testEmail, paragraphKeys: ["layout.sentFrom"], params: { address: value } },
      "en",
    );

    expect(email.text).toContain(`Sent by NotHomeAlone at ${value}.`);
    expect(email.text).toContain(`<b>Smith & "Sons"</b>`);
    expect(email.html).toContain(
      "Sent by NotHomeAlone at &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;.",
    );
    expect(email.html).toContain("&lt;b&gt;Smith &amp; &quot;Sons&quot;&lt;/b&gt;");
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>");
  });

  it("makes the button and the footer link absolute on the instance's origin", () => {
    const email = layout().render(linkedEmail("/account/email/confirm?token=a&b=c"), "en");

    expect(email.text).toContain(
      "Test email from NotHomeAlone: https://family.example/account/email/confirm?token=a&b=c",
    );
    expect(email.text).toContain(
      "An admin sent it from Settings › Email.: https://family.example/account/notifications",
    );
    expect(email.html).toContain(
      'href="https://family.example/account/email/confirm?token=a&amp;b=c"',
    );
    expect(email.html).toContain('href="https://family.example/account/notifications"');
    expect(email.html).toContain(
      "If the button doesn&#39;t work, copy this link into your browser:",
    );
  });

  it.each([
    ["a path not starting with /", "account"],
    ["a path starting with //", "//evil.example/account"],
    ["a full URL", "https://evil.example/account"],
    ["a path with a backslash after the /", "/\\evil.example"],
  ])("refuses %s, for the button and the footer link alike", (_case, path) => {
    expect(() => layout().render(linkedEmail(path), "en")).toThrow(EmailLinkError);
    expect(() => layout().render(linkedEmail("/account", path), "en")).toThrow(EmailLinkError);
  });

  it("keeps a subject on one line, whatever its values hold", () => {
    const email = layout().render(
      {
        ...testEmail,
        subjectKey: "layout.sentFrom",
        params: { address: "one\r\nBcc: someone@example.com\nthree" },
      },
      "en",
    );

    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.subject).toBe("Sent by NotHomeAlone at one Bcc: someone@example.com three.");
  });
});
