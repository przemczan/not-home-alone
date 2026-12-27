import { onTestFinished, describe, expect, it } from "vitest";
import {
  NOTE_ADDED,
  NOTE_REMINDER,
  NOTES,
  child,
  noteReminder,
  parent,
  reminderSetup,
} from "../../test-support/reminder-test-module.ts";
import { silentLogger, temporaryFileStorage } from "../../test-support/test-app.ts";
import { ModuleDataDeletion } from "../modules/module-data-deletion.ts";
import { NotificationTypeRegistry } from "./notification-types.ts";
import {
  createModuleReminders,
  ReminderRefusedError,
  ReminderStore,
  type ReminderEntry,
} from "./reminders.ts";

describe("the reminders port", () => {
  it("stores each reminder with its member, type, moment in UTC, params and link", () => {
    const setup = reminderSetup();
    const moment = new Date("2026-03-02T07:30:00.000Z");

    setup.replace("note-1", [
      {
        memberId: parent.memberId,
        type: NOTE_REMINDER,
        moment,
        params: { title: "Bins", count: 2 },
        link: "/notes/note-1",
      },
    ]);

    expect(setup.rows()).toEqual([
      expect.objectContaining({
        familyId: setup.familyId,
        moduleKey: NOTES,
        itemId: "note-1",
        memberId: parent.memberId,
        type: NOTE_REMINDER,
        moment,
        params: JSON.stringify({ title: "Bins", count: 2 }),
        link: "/notes/note-1",
        createdAt: setup.clock.now(),
      }),
    ]);
  });

  it("replaces only the item's reminders, or only those of the members it names", () => {
    const setup = reminderSetup();
    setup.replace("note-1", [
      noteReminder(setup, parent.memberId, 10),
      noteReminder(setup, child.memberId, 10),
    ]);
    setup.replace("note-2", [noteReminder(setup, parent.memberId, 20)]);

    setup.replace("note-1", [noteReminder(setup, child.memberId, 30)], [child.memberId]);

    expect(setup.rows().map((row) => [row.itemId, row.memberId])).toEqual([
      ["note-1", parent.memberId],
      ["note-2", parent.memberId],
      ["note-1", child.memberId],
    ]);

    setup.replace("note-1", []);

    expect(setup.rows().map((row) => row.itemId)).toEqual(["note-2"]);
  });

  it("removes the item's reminders, or only those of the members it names", () => {
    const setup = reminderSetup();
    setup.replace("note-1", [
      noteReminder(setup, parent.memberId, 10),
      noteReminder(setup, child.memberId, 10),
    ]);
    setup.replace("note-2", [noteReminder(setup, parent.memberId, 20)]);
    const remove = (itemId: string, memberIds?: readonly string[]): void => {
      setup.database.db.transaction((tx) => {
        setup.notifications.reminders.removeForItem(tx, {
          moduleKey: NOTES,
          itemId,
          ...(memberIds === undefined ? {} : { memberIds }),
        });
      });
    };

    remove("note-1", [child.memberId]);
    expect(setup.rows().map((row) => [row.itemId, row.memberId])).toEqual([
      ["note-1", parent.memberId],
      ["note-2", parent.memberId],
    ]);

    remove("note-1");
    expect(setup.rows().map((row) => row.itemId)).toEqual(["note-2"]);
  });

  it("rolls back with the module's transaction", () => {
    const setup = reminderSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 10)]);
    const before = setup.rows();

    expect(() => {
      setup.database.db.transaction((tx) => {
        setup.notifications.reminders.replaceForItem(tx, {
          moduleKey: NOTES,
          itemId: "note-1",
          reminders: [noteReminder(setup, child.memberId, 5)],
        });
        throw new Error("The module's change failed");
      });
    }).toThrow("The module's change failed");

    expect(setup.rows()).toEqual(before);
  });

  it.each<[string, Partial<ReminderEntry>, string]>([
    ["an unknown type", { type: `${NOTES}.unknown` }, "No module declares"],
    ["a link off the app", { link: "//elsewhere.example" }, "not an app path"],
    ["an invalid moment", { moment: new Date(Number.NaN) }, "no valid moment"],
  ])("refuses %s", (_case, change, message) => {
    const setup = reminderSetup();

    expect(() => {
      setup.replace("note-1", [{ ...noteReminder(setup, parent.memberId, 10), ...change }]);
    }).toThrow(message);
    expect(setup.rows()).toEqual([]);
  });

  it("refuses another module's type", () => {
    const setup = reminderSetup();

    expect(() => {
      setup.database.db.transaction((tx) => {
        setup.notifications.reminders.replaceForItem(tx, {
          moduleKey: "chores",
          itemId: "chore-1",
          reminders: [noteReminder(setup, parent.memberId, 10)],
        });
      });
    }).toThrow("isn't its own type");
    expect(setup.rows()).toEqual([]);
  });

  it("refuses a type for admins", () => {
    const setup = reminderSetup();
    const types = new NotificationTypeRegistry(
      [],
      [{ name: "backup-failed", titleKey: "backupFailed.title", audience: "admins" }],
    );
    const port = createModuleReminders(
      new ReminderStore({ db: setup.database.db, familyId: setup.familyId, clock: setup.clock }),
      types,
      { nudge: () => undefined },
    );

    expect(() => {
      port.replaceForItem(setup.database.db, {
        moduleKey: NOTES,
        itemId: "note-1",
        reminders: [{ ...noteReminder(setup, parent.memberId, 10), type: "backup-failed" }],
      });
    }).toThrow("is for admins");
    expect(setup.rows()).toEqual([]);
  });

  it("refuses a reminder of a member outside those it replaces", () => {
    const setup = reminderSetup();

    expect(() => {
      setup.replace("note-1", [noteReminder(setup, child.memberId, 10)], [parent.memberId]);
    }).toThrow(ReminderRefusedError);
  });

  it("accepts every type its module declares, not only those with a next occurrence", () => {
    const setup = reminderSetup();

    setup.replace("note-1", [{ ...noteReminder(setup, parent.memberId, 10), type: NOTE_ADDED }]);

    expect(setup.rows()).toHaveLength(1);
  });
});

describe("deleting a member's or a module's data", () => {
  it("deletes a removed member's reminders and keeps the others'", () => {
    const setup = reminderSetup();
    setup.replace("note-1", [
      noteReminder(setup, parent.memberId, 10),
      noteReminder(setup, child.memberId, 10),
    ]);

    setup.notifications.deleteMemberData(setup.database.db, setup.familyId, child.memberId);

    expect(setup.rows().map((row) => row.memberId)).toEqual([parent.memberId]);
  });

  it("deletes a module's reminders with its data", async () => {
    const setup = reminderSetup();
    const storage = await temporaryFileStorage(setup.database);
    onTestFinished(() => storage.close());
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 10)]);
    setup.replace("note-2", [noteReminder(setup, child.memberId, 20)]);

    await new ModuleDataDeletion({
      registry: setup.registry,
      database: setup.database,
      familyId: setup.familyId,
      files: storage.files,
      notifications: setup.notifications,
      madeThrough: { deleteForModule: () => undefined },
      logger: silentLogger,
    }).delete(NOTES);

    expect(setup.rows()).toEqual([]);
  });
});
