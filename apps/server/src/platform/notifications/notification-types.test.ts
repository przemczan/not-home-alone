import { join } from "node:path";
import { languages, resources } from "@nothomealone/translations";
import { afterEach, describe, expect, it } from "vitest";
import { modules as instanceModules } from "../../modules.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../test-support/unused-disk-space.ts";
import { noMadeThrough } from "../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../test-support/unused-email.ts";
import { unusedAppPush } from "../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../test-support/unused-links.ts";
import { unusedMedia } from "../../test-support/unused-media.ts";
import type { ModuleNotificationType, ModulePlatform } from "../modules/module-definition.ts";
import {
  NotificationTypeRegistrationError,
  NotificationTypeRegistry,
  type RegisteredNotificationType,
} from "./notification-types.ts";
import { platformNotificationTypes } from "./platform-notification-types.ts";
import { Transactions } from "../database/transactions.ts";
import { unusedWebhookPorts } from "../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../storage/uploads/module-uploads.ts";

function declared(
  name: string,
  audience: ModuleNotificationType["audience"] = "members",
): ModuleNotificationType {
  return { name, titleKey: `notifications.${name}.title`, audience };
}

const storages: TestFileStorage[] = [];

afterEach(async () => {
  await Promise.all(storages.splice(0).map(async (storage) => storage.close()));
});

/** The instance's modules as app.ts builds them, on ports that do nothing. */
async function instanceRegistry(): Promise<NotificationTypeRegistry> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  storages.push(storage);
  const platform: ModulePlatform = {
    database,
    transactions: new Transactions(database.sqlite),
    clock: new FakeClock(),
    liveEvents: { publish: () => undefined },
    files: storage.files,
    uploads: new UploadClaims(new FakeClock()),
    media: unusedMedia,
    email: unusedEmail,
    notifications: {
      notify: async () => undefined,
      withdraw: () => undefined,
      markRead: () => undefined,
    },
    reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
    connections: { thatMayKnowWhoIsHome: () => [] },
    ...unusedWebhookPorts,
    timeZones: { family: () => "UTC", ofMember: () => "UTC" },
    audit: { record: () => undefined },
    instanceOrigin: "http://localhost:3000",
    mapsFolder: join(storage.dataDir, "maps"),
    diskSpace: unusedDiskSpace,
    outgoingFetch: unusedOutgoingFetch,
    seals: unusedSeals,
    madeThrough: noMadeThrough,
    release: "0.0.0-test",
    logger: silentLogger,
    modules: { isOn: () => true },
    links: unusedLinks,
    familyPosts: unusedFamilyPosts,
    appPush: unusedAppPush,
    appSessions: unusedAppSessions,
    members: {
      find: () => undefined,
      list: () => [],
      parents: () => [],
      permissionFor: () => "none",
    },
  };
  return new NotificationTypeRegistry(
    instanceModules.map((createModule) => createModule(platform)),
    platformNotificationTypes,
  );
}

function isTexts(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

/**
 * Whether a language's texts have the key, nested keys joined with dots, a plural or context one
 * by its variants, such as `_other` or `_reserve`.
 */
function hasKey(texts: unknown, key: string): boolean {
  const parts = key.split(".");
  const last = parts.pop() ?? "";
  let node: unknown = texts;
  for (const part of parts) {
    if (!isTexts(node)) return false;
    node = node[part];
  }
  return (
    isTexts(node) &&
    Object.entries(node).some(
      ([each, text]) => (each === last || each.startsWith(`${last}_`)) && typeof text === "string",
    )
  );
}

/** Every key a type's texts need that a language's resources lack, as `<language>:<namespace>:<key>`. */
function missingTexts(
  types: readonly RegisteredNotificationType[],
  texts: Readonly<Record<string, Readonly<Record<string, unknown>>>> = resources,
): readonly string[] {
  return types.flatMap(({ moduleKey, namespace, declaration }) =>
    [
      declaration.titleKey,
      declaration.bodyKey,
      declaration.settingsLabelKey,
      // The notification settings title a module's types with its name.
      moduleKey === null ? undefined : "name",
    ]
      .filter((key) => key !== undefined)
      .flatMap((key) =>
        languages
          .filter((language) => !hasKey(texts[language]?.[namespace], key))
          .map((language) => `${language}:${namespace}:${key}`),
      ),
  );
}

describe("NotificationTypeRegistry", () => {
  it("names a module's type by its module and a platform type alone, each in its namespace", () => {
    const choreDone = declared("chore-done");
    const backupFailed = declared("backup-failed", "admins");

    const registry = new NotificationTypeRegistry(
      [{ key: "chores", notificationTypes: [choreDone] }, { key: "notes" }],
      [backupFailed],
    );

    expect(registry.get("chores.chore-done")).toEqual({
      type: "chores.chore-done",
      moduleKey: "chores",
      offersEmail: true,
      namespace: "chores",
      declaration: choreDone,
    });
    expect(registry.get("backup-failed")).toEqual({
      type: "backup-failed",
      moduleKey: null,
      offersEmail: true,
      namespace: "notifications",
      declaration: backupFailed,
    });
    expect(registry.get("chore-done")).toBeUndefined();
    expect(registry.all().map((each) => each.type)).toEqual(["backup-failed", "chores.chore-done"]);
  });

  it("offers email for a type unless its declaration says it offers none", () => {
    const registry = new NotificationTypeRegistry(
      [
        {
          key: "chat",
          notificationTypes: [
            { ...declared("room-message"), offersEmail: false },
            { ...declared("mention"), offersEmail: true },
          ],
        },
      ],
      [],
    );

    expect(registry.get("chat.room-message")?.offersEmail).toBe(false);
    expect(registry.get("chat.mention")?.offersEmail).toBe(true);
  });

  it("lets two modules declare the same name, as their full types differ", () => {
    const registry = new NotificationTypeRegistry(
      [
        { key: "chores", notificationTypes: [declared("item-added")] },
        { key: "notes", notificationTypes: [declared("item-added")] },
      ],
      [declared("item-added")],
    );

    expect(registry.all().map((each) => each.type)).toEqual([
      "item-added",
      "chores.item-added",
      "notes.item-added",
    ]);
  });

  it.each(["ItemAdded", "item_added", "item.added", "-item", ""])(
    "refuses the name %j, which is not kebab-case",
    (name) => {
      expect(
        () =>
          new NotificationTypeRegistry(
            [{ key: "chores", notificationTypes: [declared(name)] }],
            [],
          ),
      ).toThrow(NotificationTypeRegistrationError);
      expect(() => new NotificationTypeRegistry([], [declared(name)])).toThrow(/not kebab-case/);
    },
  );

  it("refuses a full type declared twice", () => {
    expect(
      () =>
        new NotificationTypeRegistry(
          [{ key: "chores", notificationTypes: [declared("chore-done"), declared("chore-done")] }],
          [],
        ),
    ).toThrow(
      new NotificationTypeRegistrationError(
        "The notification type chores.chore-done is declared twice",
      ),
    );
    expect(
      () =>
        new NotificationTypeRegistry([], [declared("backup-failed"), declared("backup-failed")]),
    ).toThrow(NotificationTypeRegistrationError);
  });

  it("refuses an admins type a module declares, as only the platform may", () => {
    expect(
      () =>
        new NotificationTypeRegistry(
          [{ key: "chores", notificationTypes: [declared("chore-done", "admins")] }],
          [],
        ),
    ).toThrow(/only the platform may/);
  });
});

describe("the declared types' texts", () => {
  it("are in every language, in the type's namespace", async () => {
    const registry = await instanceRegistry();

    expect(missingTexts(registry.all())).toEqual([]);
  });

  it("are checked: a key missing from a language is found", () => {
    const registry = new NotificationTypeRegistry(
      [
        {
          key: "shopping-list",
          notificationTypes: [
            {
              name: "list-shared",
              titleKey: "name",
              bodyKey: "missing.body",
              settingsLabelKey: "missing.settingsLabel",
              audience: "members",
            },
          ],
        },
        { key: "unnamed", notificationTypes: [declared("chore-done")] },
      ],
      [
        {
          name: "backup-failed",
          titleKey: "bell.label",
          bodyKey: "page.title",
          audience: "admins",
        },
      ],
    );
    const unnamed = { notifications: { "chore-done": { title: "Chore done" } } };
    const texts = {
      pl: { ...resources.pl, notifications: {}, unnamed },
      en: { ...resources.en, unnamed },
    };

    expect(missingTexts(registry.all(), texts).toSorted()).toEqual(
      [
        "pl:shopping-list:missing.body",
        "en:shopping-list:missing.body",
        "pl:shopping-list:missing.settingsLabel",
        "en:shopping-list:missing.settingsLabel",
        "pl:unnamed:name",
        "en:unnamed:name",
        "pl:notifications:bell.label",
        "pl:notifications:page.title",
      ].toSorted(),
    );
  });

  it("reads a plural or context key by its variants, and a nested key by its path", () => {
    expect(hasKey(resources.en.notifications, "bell.labelWithUnread")).toBe(true);
    expect(hasKey(resources.pl.notifications, "bell.labelWithUnread")).toBe(true);
    expect(hasKey(resources.en.notifications, "free-space-low.body")).toBe(true);
    expect(hasKey(resources.en.notifications, "free-space-low.bodyText")).toBe(false);
    expect(hasKey(resources.en.notifications, "bell")).toBe(false);
    expect(hasKey(resources.en.notifications, "bell.label.more")).toBe(false);
    expect(hasKey(undefined, "bell.label")).toBe(false);
  });
});
