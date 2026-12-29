import type { Permission } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../test-support/test-app.ts";
import type { Database } from "../../database/open.ts";
import { ensureInstanceFamily } from "../../family.ts";
import type { ModuleAccess } from "../../live-updates/audience-filter.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import { NotificationTypeRegistry } from "../notification-types.ts";
import {
  ADMIN_RESET,
  AI_PROVIDER_NEEDS_ADMIN,
  CONNECTIONS_NEED_UPDATE,
  WEBHOOK_SWITCHED_OFF,
  WEBHOOKS_TO_SET_UP_AGAIN,
  BACKUP_FAILED,
  BACKUPS_WORK_AGAIN,
  FREE_SPACE_LOW,
  platformNotificationTypes,
} from "../platform-notification-types.ts";
import {
  EmailNotOfferedError,
  EqualQuietHoursError,
  NotificationEmailUnavailableError,
  NotificationSettings,
  NotificationTypeNotFoundError,
} from "./notification-settings.ts";
import { NotificationSettingsStore } from "./settings-store.ts";

const CHORES = "chores";
const CHORE_ADDED = `${CHORES}.chore-added`;
const CHORE_DONE = `${CHORES}.chore-done`;
const FAMILY_NEWS = "family-news";
const ADMIN_TYPES = [
  ADMIN_RESET,
  FREE_SPACE_LOW,
  BACKUP_FAILED,
  BACKUPS_WORK_AGAIN,
  AI_PROVIDER_NEEDS_ADMIN,
  WEBHOOK_SWITCHED_OFF,
  CONNECTIONS_NEED_UPDATE,
  WEBHOOKS_TO_SET_UP_AGAIN,
];

const parent = recipient("parent-1", "parent");
const admin = recipient("admin-1", "parent", true);
const child = recipient("child-1", "child");

function recipient(
  memberId: string,
  role: NotificationRecipient["role"],
  isAdmin = false,
): NotificationRecipient {
  return {
    memberId,
    role,
    isAdmin,
    language: "en",
    disabled: false,
    timeZone: "Europe/Warsaw",
    email: `${memberId}@example.com`,
  };
}

class FakeModuleAccess implements ModuleAccess {
  on = true;
  readonly permissions = new Map<string, Permission>();

  isOn(moduleKey: string): boolean {
    return moduleKey === CHORES && this.on;
  }

  permissionFor(member: { readonly memberId: string }, moduleKey: string): Permission {
    if (moduleKey !== CHORES) throw new Error(`Asked of another module, ${moduleKey}`);
    return this.permissions.get(member.memberId) ?? "view";
  }
}

const databases: Database[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.sqlite.close();
});

function setup() {
  const database = migratedDatabase();
  databases.push(database);
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const store = new NotificationSettingsStore({ db: database.db, familyId, clock });
  const moduleAccess = new FakeModuleAccess();
  const types = new NotificationTypeRegistry(
    [
      {
        key: CHORES,
        notificationTypes: [
          { name: "chore-added", titleKey: "notifications.choreAdded.title", audience: "members" },
          {
            name: "chore-done",
            titleKey: "notifications.choreDone.title",
            settingsLabelKey: "notifications.choreDone.setting",
            audience: "members",
            offersEmail: false,
          },
        ],
      },
    ],
    [
      ...platformNotificationTypes.filter((type) => type.audience === "admins"),
      { name: FAMILY_NEWS, titleKey: "familyNews.title", audience: "members" },
    ],
  );
  const mailServer = { set: true };
  const settings = new NotificationSettings({
    store,
    types,
    moduleAccess,
    emailAvailable: () => mailServer.set,
  });
  const typesOf = (member: NotificationRecipient): string[] =>
    settings.forMember(member).types.map((type) => type.type);
  const rowCount = (table: string): number =>
    database.sqlite.prepare<[], { n: number }>(`SELECT count(*) AS n FROM ${table}`).get()?.n ?? 0;
  return { database, store, moduleAccess, mailServer, settings, typesOf, rowCount };
}

describe("NotificationSettings.forMember", () => {
  it("lists each type the member may receive with in-app and push on and email off, the platform's first", () => {
    const { settings } = setup();

    expect(settings.forMember(parent)).toEqual({
      timeZone: "Europe/Warsaw",
      quietHours: { enabled: false, from: "22:00", to: "07:00" },
      emailAvailability: "available",
      types: [
        {
          type: FAMILY_NEWS,
          moduleKey: null,
          namespace: "notifications",
          labelKey: "familyNews.title",
          inApp: true,
          push: true,
          email: false,
          emailOffered: true,
        },
        {
          type: CHORE_ADDED,
          moduleKey: CHORES,
          namespace: CHORES,
          labelKey: "notifications.choreAdded.title",
          inApp: true,
          push: true,
          email: false,
          emailOffered: true,
        },
        {
          type: CHORE_DONE,
          moduleKey: CHORES,
          namespace: CHORES,
          labelKey: "notifications.choreDone.setting",
          inApp: true,
          push: true,
          email: false,
          emailOffered: false,
        },
      ],
    });
  });

  it("lists the admin alerts to admins alone, labelled by their settings key", () => {
    const { settings, typesOf } = setup();

    expect(typesOf(admin)).toEqual([...ADMIN_TYPES, FAMILY_NEWS, CHORE_ADDED, CHORE_DONE]);
    expect(typesOf(parent)).toEqual([FAMILY_NEWS, CHORE_ADDED, CHORE_DONE]);
    expect(typesOf(child)).toEqual([FAMILY_NEWS, CHORE_ADDED, CHORE_DONE]);
    expect(settings.forMember(admin).types[0]).toMatchObject({
      type: ADMIN_RESET,
      moduleKey: null,
      namespace: "notifications",
      labelKey: `types.${ADMIN_RESET}`,
    });
  });

  it("leaves out a switched-off module's types, keeping the platform's", () => {
    const { moduleAccess, typesOf } = setup();
    moduleAccess.on = false;

    expect(typesOf(parent)).toEqual([FAMILY_NEWS]);
    expect(typesOf(admin)).toEqual([...ADMIN_TYPES, FAMILY_NEWS]);
  });

  it("leaves out a module's types for a member whose permission on it is none, and only for them", () => {
    const { moduleAccess, typesOf } = setup();
    moduleAccess.permissions.set(child.memberId, "none");

    expect(typesOf(child)).toEqual([FAMILY_NEWS]);
    expect(typesOf(parent)).toEqual([FAMILY_NEWS, CHORE_ADDED, CHORE_DONE]);
  });

  it("answers the member's own settings, not another member's", () => {
    const { settings } = setup();
    settings.setType(parent, CHORE_ADDED, { inApp: false, push: true });
    settings.setType(child, CHORE_ADDED, { inApp: true, push: false });

    expect(settings.forMember(parent).types[1]).toMatchObject({ inApp: false, push: true });
    expect(settings.forMember(child).types[1]).toMatchObject({ inApp: true, push: false });
    expect(settings.forMember(admin).types.every((type) => type.inApp && type.push)).toBe(true);
  });

  it("answers whether email can reach the member, a missing mail server first", () => {
    const { settings, mailServer } = setup();
    const withoutEmail = { ...parent, email: null };

    expect(settings.forMember(parent).emailAvailability).toBe("available");
    expect(settings.forMember(withoutEmail).emailAvailability).toBe("no-confirmed-email");

    mailServer.set = false;

    expect(settings.forMember(parent).emailAvailability).toBe("email-not-set");
    expect(settings.forMember(withoutEmail).emailAvailability).toBe("email-not-set");
  });

  it("answers a stored email switch as stored while email is unavailable", () => {
    const { settings, mailServer } = setup();
    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true, email: true });

    mailServer.set = false;

    expect(settings.forMember(parent).types[1]).toMatchObject({ type: CHORE_ADDED, email: true });
    expect(settings.forMember({ ...parent, email: null }).types[1]).toMatchObject({ email: true });
  });

  it("answers email off for a type that offers none, even when stored on", () => {
    const { settings, store } = setup();
    store.setTypeChannels(parent.memberId, CHORE_DONE, { inApp: true, push: true, email: true });

    expect(settings.forMember(parent).types[2]).toMatchObject({
      type: CHORE_DONE,
      email: false,
      emailOffered: false,
    });
  });

  it("answers the member's resolved time zone", () => {
    const { settings } = setup();
    expect(settings.forMember({ ...parent, timeZone: "Asia/Tokyo" }).timeZone).toBe("Asia/Tokyo");
  });
});

describe("NotificationSettings.setType", () => {
  it("stores a change and deletes the row once both channels are on again", () => {
    const { settings, store, rowCount } = setup();

    settings.setType(parent, CHORE_ADDED, { inApp: false, push: false });
    expect(rowCount("notification_type_settings")).toBe(1);
    settings.setType(parent, CHORE_ADDED, { inApp: true, push: false });
    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual({
      inApp: true,
      push: false,
      email: false,
    });
    expect(rowCount("notification_type_settings")).toBe(1);

    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true });

    expect(rowCount("notification_type_settings")).toBe(0);
    expect(settings.forMember(parent).types[1]).toMatchObject({ inApp: true, push: true });
  });

  it("stores nothing for a type set to the default it already has", () => {
    const { settings, rowCount } = setup();

    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true });

    expect(rowCount("notification_type_settings")).toBe(0);
  });

  it("keeps a switched-off module's settings, which come back when it is on again", () => {
    const { settings, store, moduleAccess, typesOf } = setup();
    settings.setType(parent, CHORE_DONE, { inApp: false, push: true });

    moduleAccess.on = false;
    expect(typesOf(parent)).toEqual([FAMILY_NEWS]);
    expect(store.changedTypes(parent.memberId).get(CHORE_DONE)).toEqual({
      inApp: false,
      push: true,
      email: false,
    });

    moduleAccess.on = true;
    expect(settings.forMember(parent).types.find((type) => type.type === CHORE_DONE)).toMatchObject(
      { inApp: false, push: true },
    );
  });

  it.each([
    ["a type nobody declares", parent, "chores.unknown"],
    ["a module's type without its prefix", parent, "chore-added"],
    ["an admin alert, for a member who isn't an admin", parent, ADMIN_RESET],
    ["an admin alert, for a child", child, BACKUP_FAILED],
  ])("refuses %s, storing nothing", (_case, member, type) => {
    const { settings, rowCount } = setup();

    expect(() => {
      settings.setType(member, type, { inApp: false, push: false });
    }).toThrow(NotificationTypeNotFoundError);
    expect(rowCount("notification_type_settings")).toBe(0);
  });

  it("refuses a switched-off module's type, and one the member's permission is none on", () => {
    const { settings, moduleAccess, rowCount } = setup();
    moduleAccess.permissions.set(child.memberId, "none");

    expect(() => {
      settings.setType(child, CHORE_ADDED, { inApp: false, push: false });
    }).toThrow(NotificationTypeNotFoundError);
    moduleAccess.on = false;
    expect(() => {
      settings.setType(parent, CHORE_ADDED, { inApp: false, push: false });
    }).toThrow(NotificationTypeNotFoundError);
    expect(rowCount("notification_type_settings")).toBe(0);
  });

  it("stores email on, and keeps it when a change leaves it out", () => {
    const { settings, store, rowCount } = setup();

    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true, email: true });
    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual({
      inApp: true,
      push: true,
      email: true,
    });
    expect(rowCount("notification_type_settings")).toBe(1);

    settings.setType(parent, CHORE_ADDED, { inApp: false, push: true });

    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual({
      inApp: false,
      push: true,
      email: true,
    });
    expect(settings.forMember(parent).types[1]).toMatchObject({
      inApp: false,
      push: true,
      email: true,
    });
  });

  it("keeps email off when a change leaves it out, deleting the row at the default", () => {
    const { settings, store, rowCount } = setup();
    settings.setType(parent, CHORE_ADDED, { inApp: false, push: true });

    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true });

    expect(store.typeChannels(parent.memberId, CHORE_ADDED).email).toBe(false);
    expect(rowCount("notification_type_settings")).toBe(0);
  });

  it("lets email be switched off while it is unavailable", () => {
    const { settings, store, mailServer, rowCount } = setup();
    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true, email: true });
    mailServer.set = false;

    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true, email: false });

    expect(store.typeChannels(parent.memberId, CHORE_ADDED).email).toBe(false);
    expect(rowCount("notification_type_settings")).toBe(0);
  });

  it("keeps a stored email switch on while email is unavailable and another switch changes", () => {
    const { settings, store, mailServer } = setup();
    settings.setType(parent, CHORE_ADDED, { inApp: true, push: true, email: true });
    mailServer.set = false;

    // A client sends every switch as it shows it, the stored email one included.
    settings.setType(parent, CHORE_ADDED, { inApp: true, push: false, email: true });

    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual({
      inApp: true,
      push: false,
      email: true,
    });
  });

  it("refuses email on for a type that offers none, storing nothing", () => {
    const { settings, rowCount } = setup();

    expect(() => {
      settings.setType(parent, CHORE_DONE, { inApp: false, push: true, email: true });
    }).toThrow(EmailNotOfferedError);
    expect(rowCount("notification_type_settings")).toBe(0);
    // Its other channels can still be changed.
    settings.setType(parent, CHORE_DONE, { inApp: false, push: true, email: false });
    expect(rowCount("notification_type_settings")).toBe(1);
  });

  it.each([
    ["no mail server is set", true, false, "email-not-set"],
    ["the member has no confirmed email", false, true, "no-confirmed-email"],
    ["neither, naming the mail server first", false, false, "email-not-set"],
  ] as const)(
    "refuses email on while %s, with the reason, storing nothing",
    (_case, hasEmail, mailServerSet, reason) => {
      const { settings, mailServer, rowCount } = setup();
      mailServer.set = mailServerSet;
      const member = hasEmail ? parent : { ...parent, email: null };

      let thrown: unknown;
      try {
        settings.setType(member, CHORE_ADDED, { inApp: false, push: true, email: true });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(NotificationEmailUnavailableError);
      expect(thrown).toMatchObject({ reason });
      expect(rowCount("notification_type_settings")).toBe(0);
    },
  );

  it("lets an admin set an admin alert", () => {
    const { settings } = setup();

    settings.setType(admin, ADMIN_RESET, { inApp: false, push: false });

    expect(settings.forMember(admin).types[0]).toMatchObject({
      type: ADMIN_RESET,
      inApp: false,
      push: false,
    });
  });
});

describe("NotificationSettings.setQuietHours", () => {
  it("offers 22:00 to 07:00, off, while the member never set them", () => {
    const { settings, store } = setup();

    expect(settings.forMember(parent).quietHours).toEqual({
      enabled: false,
      from: "22:00",
      to: "07:00",
    });
    expect(store.quietHours(parent.memberId)).toBeUndefined();
  });

  it("stores the member's quiet hours and answers them, switched off too", () => {
    const { settings, store } = setup();

    settings.setQuietHours(parent, { enabled: true, from: "23:15", to: "06:45" });

    expect(settings.forMember(parent).quietHours).toEqual({
      enabled: true,
      from: "23:15",
      to: "06:45",
    });
    expect(store.quietHours(parent.memberId)).toEqual({
      enabled: true,
      startMinute: 23 * 60 + 15,
      endMinute: 6 * 60 + 45,
    });
    expect(settings.forMember(child).quietHours.enabled).toBe(false);

    settings.setQuietHours(parent, { enabled: false, from: "13:00", to: "14:00" });

    expect(settings.forMember(parent).quietHours).toEqual({
      enabled: false,
      from: "13:00",
      to: "14:00",
    });
  });

  it("refuses the same start and end, keeping what was set", () => {
    const { settings } = setup();
    settings.setQuietHours(parent, { enabled: true, from: "22:00", to: "07:00" });

    for (const time of ["22:00", "00:00", "07:30"]) {
      expect(() => {
        settings.setQuietHours(parent, { enabled: true, from: time, to: time });
      }).toThrow(EqualQuietHoursError);
      expect(() => {
        settings.setQuietHours(parent, { enabled: false, from: time, to: time });
      }).toThrow(EqualQuietHoursError);
    }
    expect(settings.forMember(parent).quietHours).toEqual({
      enabled: true,
      from: "22:00",
      to: "07:00",
    });
  });
});

describe("NotificationSettingsStore's type channels", () => {
  it("answers in-app and push on and email off for a type never changed", () => {
    const { store } = setup();

    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual({
      inApp: true,
      push: true,
      email: false,
    });
    expect(store.changedTypes(parent.memberId).size).toBe(0);
  });

  it.each([
    { inApp: true, push: true, email: true },
    { inApp: false, push: true, email: true },
    { inApp: true, push: false, email: false },
    { inApp: false, push: false, email: true },
  ])("stores and answers in-app $inApp, push $push and email $email", (channels) => {
    const { store, rowCount } = setup();

    store.setTypeChannels(parent.memberId, CHORE_ADDED, channels);

    expect(store.typeChannels(parent.memberId, CHORE_ADDED)).toEqual(channels);
    expect(store.changedTypes(parent.memberId).get(CHORE_ADDED)).toEqual(channels);
    expect(rowCount("notification_type_settings")).toBe(1);
  });

  it("deletes the row only at the default, keeping it for in-app and push on with email on", () => {
    const { store, rowCount } = setup();

    store.setTypeChannels(parent.memberId, CHORE_ADDED, { inApp: true, push: true, email: true });
    expect(rowCount("notification_type_settings")).toBe(1);

    store.setTypeChannels(parent.memberId, CHORE_ADDED, { inApp: true, push: true, email: false });
    expect(rowCount("notification_type_settings")).toBe(0);
    expect(store.typeChannels(parent.memberId, CHORE_ADDED).email).toBe(false);
  });
});
