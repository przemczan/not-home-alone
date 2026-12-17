import { EmailLayout, type Email } from "../platform/email/index.ts";

/** The email port of a module test that sends no email: no mail server is set, so none goes. */
export const unusedEmail: Email = {
  sender: {
    isSet: () => false,
    send: () => Promise.resolve({ sent: false, reason: "not-set" }),
  },
  layout: new EmailLayout({
    origin: "http://localhost:3000",
    familyName: () => null,
    fallbackLanguage: "en",
  }),
};
