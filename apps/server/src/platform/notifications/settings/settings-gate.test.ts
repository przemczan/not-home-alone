import { afterEach, describe, expect, it } from "vitest";
import { accountRecipients } from "../../../account-recipients.ts";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../test-support/test-app.ts";
import type { Database } from "../../database/open.ts";
import { ensureInstanceFamily } from "../../family.ts";
import { FamilySettings } from "../../family-settings.ts";
import type { NotificationChannelKey } from "../notification-channel.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import { NotificationTypeRegistry } from "../notification-types.ts";
import { ADMIN_RESET, platformNotificationTypes } from "../platform-notification-types.ts";
import { parseTimeOfDay } from "./quiet-hours.ts";
import { SettingsGate } from "./settings-gate.ts";
import { NotificationSettingsStore } from "./settings-store.ts";

const CHORES = "chores";
const CHORE_ADDED = `${CHORES}.chore-added`;
const CHORE_CHAT = `${CHORES}.chore-chat`;
/** 21:30 UTC: 23:30 in Warsaw in June, 17:30 in New York, inside 22:00–07:00 only in Warsaw. */
const EVENING = new Date("2026-06-10T21:30:00.000Z");
/** 12:00 UTC: outside 22:00–07:00 in UTC and Warsaw alike. */
const NOON = new Date("2026-06-10T12:00:00.000Z");
const CHANNELS: readonly NotificationChannelKey[] = ["in-app", "web-push"];

const types = new NotificationTypeRegistry(
  [
    {
      key: CHORES,
      notificationTypes: [
        { name: "chore-added", titleKey: "t", audience: "members" },
        { name: "chore-chat", titleKey: "t", audience: "members", offersEmail: false },
      ],
    },
  ],
  platformNotificationTypes,
);

function registered(type: string) {
  const found = types.get(type);
  if (found === undefined) throw new Error(`No type ${type}`);
  return found;
}

const member: NotificationRecipient = {
  memberId: "member-1",
  role: "parent",
  isAdmin: true,
  language: "en",
  disabled: false,
  timeZone: "Europe/Warsaw",
  email: "member-1@example.com",
};

const databases: Database[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.sqlite.close();
});

function setup() {
  const database = migratedDatabase();
  databases.push(database);
  const familyId = ensureInstanceFamily(database.db);
  const store = new NotificationSettingsStore({
    db: database.db,
    familyId,
    clock: new FakeClock(),
  });
  const gate = new SettingsGate(store);
  const allows = (
    channel: NotificationChannelKey,
    options: {
      readonly type?: string;
      readonly at?: Date;
      readonly recipient?: NotificationRecipient;
    } = {},
  ): boolean =>
    gate.allows({
      recipient: options.recipient ?? member,
      type: registered(options.type ?? CHORE_ADDED),
      channel,
      at: options.at ?? NOON,
    });
  const quietHours = (memberId: string, from: string, to: string, enabled = true): void => {
    store.setQuietHours(memberId, {
      enabled,
      startMinute: parseTimeOfDay(from),
      endMinute: parseTimeOfDay(to),
    });
  };
  return { database, familyId, store, allows, quietHours };
}

describe("SettingsGate", () => {
  it("allows in-app and push and holds back email while the member changed nothing", () => {
    const { allows } = setup();
    for (const channel of CHANNELS) expect(allows(channel)).toBe(true);
    expect(allows("email")).toBe(false);
  });

  it.each([
    { inApp: true, push: true, email: false },
    { inApp: true, push: false, email: true },
    { inApp: false, push: true, email: true },
    { inApp: false, push: false, email: false },
    { inApp: false, push: false, email: true },
  ])("follows in-app $inApp, push $push and email $email on each channel", (channels) => {
    const { store, allows } = setup();
    store.setTypeChannels(member.memberId, CHORE_ADDED, channels);

    expect(allows("in-app")).toBe(channels.inApp);
    expect(allows("web-push")).toBe(channels.push);
    expect(allows("email")).toBe(channels.email);
    // Every channel but the in-app list and email is a push.
    expect(allows("native-push")).toBe(channels.push);
  });

  it("holds back email for a type that offers none, even when stored on, leaving push as it is", () => {
    const { store, allows } = setup();
    store.setTypeChannels(member.memberId, CHORE_CHAT, { inApp: true, push: true, email: true });

    expect(allows("email", { type: CHORE_CHAT })).toBe(false);
    expect(allows("in-app", { type: CHORE_CHAT })).toBe(true);
    expect(allows("web-push", { type: CHORE_CHAT })).toBe(true);
  });

  it("reads only the type's own setting, and only the member's", () => {
    const { store, allows } = setup();
    store.setTypeChannels(member.memberId, CHORE_ADDED, { inApp: false, push: false, email: true });

    expect(allows("email")).toBe(true);
    expect(allows("email", { type: ADMIN_RESET })).toBe(false);
    expect(allows("email", { recipient: { ...member, memberId: "member-2" } })).toBe(false);
    for (const channel of CHANNELS) {
      expect(allows(channel, { type: ADMIN_RESET })).toBe(true);
      expect(allows(channel, { recipient: { ...member, memberId: "member-2" } })).toBe(true);
    }
  });

  it("follows the member's settings for an admin alert as for any type", () => {
    const { store, allows } = setup();
    store.setTypeChannels(member.memberId, ADMIN_RESET, {
      inApp: false,
      push: true,
      email: true,
    });

    expect(allows("in-app", { type: ADMIN_RESET })).toBe(false);
    expect(allows("web-push", { type: ADMIN_RESET })).toBe(true);
    expect(allows("email", { type: ADMIN_RESET })).toBe(true);

    store.setTypeChannels(member.memberId, ADMIN_RESET, { inApp: true, push: false, email: false });

    expect(allows("in-app", { type: ADMIN_RESET })).toBe(true);
    expect(allows("web-push", { type: ADMIN_RESET })).toBe(false);
    expect(allows("email", { type: ADMIN_RESET })).toBe(false);
  });

  it("holds back push during quiet hours, in the member's zone, and never the in-app list", () => {
    const { allows, quietHours } = setup();
    quietHours(member.memberId, "22:00", "07:00");

    expect(allows("web-push", { at: EVENING })).toBe(false);
    expect(allows("web-push", { at: EVENING, type: ADMIN_RESET })).toBe(false);
    expect(allows("in-app", { at: EVENING })).toBe(true);
    expect(allows("web-push", { at: NOON })).toBe(true);
    // The same moment is 17:30 in New York.
    expect(
      allows("web-push", { at: EVENING, recipient: { ...member, timeZone: "America/New_York" } }),
    ).toBe(true);
  });

  it("holds back email during quiet hours, in the member's zone, as push", () => {
    const { store, allows, quietHours } = setup();
    store.setTypeChannels(member.memberId, CHORE_ADDED, { inApp: true, push: true, email: true });
    quietHours(member.memberId, "22:00", "07:00");

    expect(allows("email", { at: EVENING })).toBe(false);
    expect(allows("email", { at: NOON })).toBe(true);
    expect(
      allows("email", { at: EVENING, recipient: { ...member, timeZone: "America/New_York" } }),
    ).toBe(true);
  });

  it("ignores quiet hours that are switched off", () => {
    const { store, allows, quietHours } = setup();
    store.setTypeChannels(member.memberId, CHORE_ADDED, { inApp: true, push: true, email: true });
    quietHours(member.memberId, "22:00", "07:00", false);

    expect(allows("web-push", { at: EVENING })).toBe(true);
    expect(allows("email", { at: EVENING })).toBe(true);
  });

  it("holds back push switched off for the type outside quiet hours too, and in-app off inside them", () => {
    const { store, allows, quietHours } = setup();
    quietHours(member.memberId, "22:00", "07:00");
    store.setTypeChannels(member.memberId, CHORE_ADDED, {
      inApp: false,
      push: false,
      email: false,
    });

    expect(allows("web-push", { at: NOON })).toBe(false);
    expect(allows("email", { at: NOON })).toBe(false);
    expect(allows("in-app", { at: EVENING })).toBe(false);
  });
});

describe("SettingsGate with the members' time zones from accounts", () => {
  type ListMembers = ReturnType<Parameters<typeof accountRecipients>[0]>;

  function withAccounts() {
    const context = setup();
    const family = new FamilySettings({ db: context.database.db, familyId: context.familyId });
    family.change({ name: null, timeZone: "UTC" });
    const members = [
      { id: "follows-family", timeZone: null },
      { id: "in-new-york", timeZone: "America/New_York" },
    ].map((each) => ({
      ...each,
      role: "parent" as const,
      isAdmin: false,
      language: null,
      disabledAt: null,
      removedAt: null,
      email: null,
    }));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the one method used.
    const listMembers = { execute: () => members } as unknown as ListMembers;
    const recipients = accountRecipients(
      () => listMembers,
      context.familyId,
      "en",
      () => family.current().timeZone,
    );
    const recipient = (memberId: string): NotificationRecipient => {
      const [found] = recipients.find([memberId]);
      if (found === undefined) throw new Error(`No member ${memberId}`);
      return found;
    };
    for (const each of members) context.quietHours(each.id, "22:00", "07:00");
    return { ...context, family, recipient };
  }

  it("moves a member with no zone of their own to the family's new zone at once", () => {
    const { allows, family, recipient } = withAccounts();

    expect(recipient("follows-family").timeZone).toBe("UTC");
    expect(allows("web-push", { at: EVENING, recipient: recipient("follows-family") })).toBe(true);

    family.change({ name: null, timeZone: "Europe/Warsaw" });

    expect(recipient("follows-family").timeZone).toBe("Europe/Warsaw");
    expect(allows("web-push", { at: EVENING, recipient: recipient("follows-family") })).toBe(false);
  });

  it("keeps a member with their own zone in it whatever the family's", () => {
    const { allows, family, recipient } = withAccounts();

    for (const familyZone of ["UTC", "Europe/Warsaw", "Asia/Tokyo"]) {
      family.change({ name: null, timeZone: familyZone });
      expect(recipient("in-new-york").timeZone).toBe("America/New_York");
      expect(allows("web-push", { at: EVENING, recipient: recipient("in-new-york") })).toBe(true);
      // 03:30 UTC is 23:30 in New York.
      expect(
        allows("web-push", {
          at: new Date("2026-06-11T03:30:00.000Z"),
          recipient: recipient("in-new-york"),
        }),
      ).toBe(false);
    }
  });
});
