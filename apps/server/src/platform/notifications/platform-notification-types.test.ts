import { aiProviderAdminReasons, webhookEndReasons } from "@nothomealone/contracts";
import { languages, resources } from "@nothomealone/translations";
import { describe, expect, it } from "vitest";
import {
  ADMIN_RESET,
  AI_PROVIDER_NEEDS_ADMIN,
  WEBHOOK_SWITCHED_OFF,
  WEBHOOKS_TO_SET_UP_AGAIN,
  ASSISTANT_CONNECTED,
  BACKUP_FAILED,
  BACKUPS_WORK_AGAIN,
  CONNECTION_MESSAGE,
  CONNECTION_MESSAGE_BODY_KEY,
  CONNECTIONS_NEED_UPDATE,
  FREE_SPACE_LOW,
  PLATFORM_NOTIFICATION_NAMESPACE,
  platformNotificationTypes,
} from "./platform-notification-types.ts";

/** The `context` values each type's params may give, which pick its texts' variants. */
const contexts: Readonly<Record<string, readonly string[]>> = {
  [ADMIN_RESET]: [],
  [FREE_SPACE_LOW]: ["twiceReserve", "reserve"],
  [BACKUP_FAILED]: [
    "target-missing",
    "not-mounted",
    "not-writable",
    "out-of-space",
    "snapshot-failed",
  ],
  [BACKUPS_WORK_AGAIN]: [],
  [AI_PROVIDER_NEEDS_ADMIN]: aiProviderAdminReasons,
  [WEBHOOK_SWITCHED_OFF]: webhookEndReasons,
  [CONNECTIONS_NEED_UPDATE]: [],
  [WEBHOOKS_TO_SET_UP_AGAIN]: [],
  [ASSISTANT_CONNECTED]: [],
  [CONNECTION_MESSAGE]: [],
};

function isTexts(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

/** The text i18next shows for the key and context: the context's variant, else the key itself. */
function textOf(texts: unknown, key: string, context: string | undefined): unknown {
  const [group = "", name = ""] = key.split(".");
  const node = isTexts(texts) ? texts[group] : undefined;
  if (!isTexts(node)) return undefined;
  return (context === undefined ? undefined : node[`${name}_${context}`]) ?? node[name];
}

describe("the platform's notification types", () => {
  it("are the admin alerts, for admins only, and those for members", () => {
    expect(platformNotificationTypes.map((type) => type.name)).toEqual(Object.keys(contexts));
    expect(
      platformNotificationTypes
        .filter((type) => type.audience === "members")
        .map((type) => type.name),
    ).toEqual([ASSISTANT_CONNECTED, CONNECTION_MESSAGE]);
  });

  it("have a title and a body for every context, in every language", () => {
    const missing = platformNotificationTypes.flatMap((type) =>
      [type.titleKey, type.bodyKey ?? CONNECTION_MESSAGE_BODY_KEY].flatMap((key) => {
        const typeContexts = contexts[type.name] ?? [];
        return (typeContexts.length === 0 ? [undefined] : typeContexts).flatMap((context) =>
          languages
            .filter(
              (language) =>
                typeof textOf(
                  resources[language][PLATFORM_NOTIFICATION_NAMESPACE],
                  key,
                  context,
                ) !== "string",
            )
            .map((language) => `${language}:${key}${context === undefined ? "" : `_${context}`}`),
        );
      }),
    );

    expect(missing).toEqual([]);
  });
});
