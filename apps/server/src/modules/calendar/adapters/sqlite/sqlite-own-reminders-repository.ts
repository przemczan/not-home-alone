import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { ReminderChoice } from "../../domain/reminder-choices.ts";
import type { OwnRemindersRepository } from "../../ports/own-reminders-repository.ts";
import { calendarEventMemberReminders } from "./schema.ts";

/**
 * Each member's own reminders on a series. A row goes with its event by cascade, so deleting a
 * series takes every member's with it.
 */
export class SqliteOwnRemindersRepository implements OwnRemindersRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, eventId: string, memberId: string): readonly ReminderChoice[] | undefined {
    return this.#db
      .select({ choices: calendarEventMemberReminders.choices })
      .from(calendarEventMemberReminders)
      .where(and(ofEvent(familyId, eventId), eq(calendarEventMemberReminders.memberId, memberId)))
      .get()?.choices;
  }

  forEvent(familyId: string, eventId: string): ReadonlyMap<string, readonly ReminderChoice[]> {
    const rows = this.#db
      .select({
        memberId: calendarEventMemberReminders.memberId,
        choices: calendarEventMemberReminders.choices,
      })
      .from(calendarEventMemberReminders)
      .where(ofEvent(familyId, eventId))
      .all();
    return new Map(rows.map((row) => [row.memberId, row.choices]));
  }

  set(
    familyId: string,
    eventId: string,
    memberId: string,
    choices: readonly ReminderChoice[],
    at: Date,
  ): void {
    const values = { choices: [...choices], changedAt: at };
    this.#db
      .insert(calendarEventMemberReminders)
      .values({ familyId, eventId, memberId, ...values })
      .onConflictDoUpdate({
        target: [calendarEventMemberReminders.eventId, calendarEventMemberReminders.memberId],
        set: values,
      })
      .run();
  }

  delete(familyId: string, eventId: string, memberId: string): void {
    this.#db
      .delete(calendarEventMemberReminders)
      .where(and(ofEvent(familyId, eventId), eq(calendarEventMemberReminders.memberId, memberId)))
      .run();
  }

  copyToSeries(familyId: string, fromEventId: string, toEventId: string, at: Date): void {
    for (const [memberId, choices] of this.forEvent(familyId, fromEventId)) {
      this.set(familyId, toEventId, memberId, choices, at);
    }
  }
}

/** Deletes a removed member's own reminders on every event, through `db`, the removal's transaction. */
export function deleteMemberOwnReminders(db: Db, familyId: string, memberId: string): void {
  db.delete(calendarEventMemberReminders)
    .where(
      and(
        eq(calendarEventMemberReminders.familyId, familyId),
        eq(calendarEventMemberReminders.memberId, memberId),
      ),
    )
    .run();
}

function ofEvent(familyId: string, eventId: string) {
  return and(
    eq(calendarEventMemberReminders.familyId, familyId),
    eq(calendarEventMemberReminders.eventId, eventId),
  );
}
