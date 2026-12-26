import enAccounts from "../locales/en/accounts.json" with { type: "json" };
import enCalendar from "../locales/en/calendar.json" with { type: "json" };
import enChat from "../locales/en/chat.json" with { type: "json" };
import enCommon from "../locales/en/common.json" with { type: "json" };
import enDocuments from "../locales/en/documents.json" with { type: "json" };
import enEmail from "../locales/en/email.json" with { type: "json" };
import enLocation from "../locales/en/location.json" with { type: "json" };
import enNotes from "../locales/en/notes.json" with { type: "json" };
import enRewards from "../locales/en/rewards.json" with { type: "json" };
import enNotifications from "../locales/en/notifications.json" with { type: "json" };
import enShoppingList from "../locales/en/shopping-list.json" with { type: "json" };
import enTasks from "../locales/en/tasks.json" with { type: "json" };
import enWebhooks from "../locales/en/webhooks.json" with { type: "json" };
import plAccounts from "../locales/pl/accounts.json" with { type: "json" };
import plCalendar from "../locales/pl/calendar.json" with { type: "json" };
import plChat from "../locales/pl/chat.json" with { type: "json" };
import plCommon from "../locales/pl/common.json" with { type: "json" };
import plDocuments from "../locales/pl/documents.json" with { type: "json" };
import plEmail from "../locales/pl/email.json" with { type: "json" };
import plLocation from "../locales/pl/location.json" with { type: "json" };
import plNotes from "../locales/pl/notes.json" with { type: "json" };
import plRewards from "../locales/pl/rewards.json" with { type: "json" };
import plNotifications from "../locales/pl/notifications.json" with { type: "json" };
import plShoppingList from "../locales/pl/shopping-list.json" with { type: "json" };
import plTasks from "../locales/pl/tasks.json" with { type: "json" };
import plWebhooks from "../locales/pl/webhooks.json" with { type: "json" };

/** The UI's languages (docs/product/decisions/0003-ui-languages.md), Polish first. */
export const languages = ["pl", "en"] as const;
export type Language = (typeof languages)[number];

export function isLanguage(value: string): value is Language {
  return (languages as readonly string[]).includes(value);
}

/**
 * Each language's texts by namespace, one JSON file each in `locales/<language>/<namespace>.json`
 * (docs/architecture/decisions/0012-translations.md). A module adds its own namespace here.
 */
export const resources = {
  pl: {
    common: plCommon,
    accounts: plAccounts,
    notifications: plNotifications,
    "shopping-list": plShoppingList,
    calendar: plCalendar,
    chat: plChat,
    tasks: plTasks,
    rewards: plRewards,
    notes: plNotes,
    email: plEmail,
    location: plLocation,
    documents: plDocuments,
    webhooks: plWebhooks,
  },
  en: {
    common: enCommon,
    accounts: enAccounts,
    notifications: enNotifications,
    "shopping-list": enShoppingList,
    calendar: enCalendar,
    chat: enChat,
    tasks: enTasks,
    rewards: enRewards,
    notes: enNotes,
    email: enEmail,
    location: enLocation,
    documents: enDocuments,
    webhooks: enWebhooks,
  },
} as const satisfies Record<Language, Record<string, unknown>>;

export type Namespace = keyof (typeof resources)[Language];
