import { and, eq, inArray, isNotNull, isNull, lt, ne, or, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Reminder, ReminderPlace, ReminderProgress } from "../../domain/reminders.ts";
import type {
  OwnReminderConsentRepository,
  ReminderPhone,
  ReminderPhoneRepository,
  ReminderRepository,
  ToldToSend,
} from "../../ports/reminder-repository.ts";
import {
  locationOwnReminderConsents,
  locationReminderPhones,
  locationReminders,
} from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteReminderRepository implements ReminderRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, ownerId: string, reminderId: string): Reminder | undefined {
    return this.#select(
      familyId,
      and(eq(locationReminders.memberId, ownerId), eq(locationReminders.id, reminderId)),
    )[0];
  }

  listOf(familyId: string, ownerId: string): readonly Reminder[] {
    return this.#select(familyId, eq(locationReminders.memberId, ownerId));
  }

  listSetAbout(familyId: string, subjectId: string): readonly Reminder[] {
    return this.#select(
      familyId,
      and(eq(locationReminders.subjectMemberId, subjectId), eq(locationReminders.status, "set")),
    );
  }

  add(familyId: string, reminder: Reminder): void {
    this.#db
      .insert(locationReminders)
      .values({ id: reminder.id, familyId, memberId: reminder.ownerId, ...columnsOf(reminder) })
      .run();
  }

  change(familyId: string, reminder: Reminder): void {
    this.#update(familyId, eq(locationReminders.id, reminder.id), columnsOf(reminder));
  }

  saveProgress(familyId: string, reminderId: string, progress: ReminderProgress): void {
    const { status, lastCameAt, notYetToldPlaceId } = progress;
    this.#update(familyId, eq(locationReminders.id, reminderId), {
      status,
      lastCameAt,
      notYetToldPlaceId,
    });
  }

  delete(familyId: string, ownerId: string, reminderId: string, at: Date): boolean {
    return this.#update(
      familyId,
      and(
        eq(locationReminders.memberId, ownerId),
        eq(locationReminders.id, reminderId),
        isNull(locationReminders.deletedAt),
      ),
      { deletedAt: at, notYetToldPlaceId: null },
    );
  }

  restore(familyId: string, ownerId: string, reminderId: string): boolean {
    return this.#update(
      familyId,
      and(
        eq(locationReminders.memberId, ownerId),
        eq(locationReminders.id, reminderId),
        isNotNull(locationReminders.deletedAt),
      ),
      { deletedAt: null },
    );
  }

  forgetNotYetToldAt(familyId: string, placeId: string): void {
    this.#update(familyId, eq(locationReminders.notYetToldPlaceId, placeId), {
      notYetToldPlaceId: null,
    });
  }

  forgetNotYetToldOf(familyId: string, subjectId: string): void {
    this.#update(familyId, eq(locationReminders.subjectMemberId, subjectId), {
      notYetToldPlaceId: null,
    });
  }

  forgetOwnNotYetTold(familyId: string, memberId: string): void {
    this.#update(
      familyId,
      and(
        eq(locationReminders.memberId, memberId),
        eq(locationReminders.subjectMemberId, memberId),
      ),
      { notYetToldPlaceId: null },
    );
  }

  remove(
    familyId: string,
    before: { readonly deleted: Date; readonly came: Date },
  ): readonly string[] {
    return this.#db
      .delete(locationReminders)
      .where(
        and(
          eq(locationReminders.familyId, familyId),
          or(
            lt(locationReminders.deletedAt, before.deleted),
            and(
              eq(locationReminders.status, "came"),
              lt(locationReminders.lastCameAt, before.came),
            ),
          ),
        ),
      )
      .returning({ id: locationReminders.id })
      .all()
      .map((row) => row.id);
  }

  #select(familyId: string, which: SQL | undefined): readonly Reminder[] {
    return this.#db
      .select()
      .from(locationReminders)
      .where(
        and(eq(locationReminders.familyId, familyId), isNull(locationReminders.deletedAt), which),
      )
      .all()
      .map(reminderOf);
  }

  #update(
    familyId: string,
    which: SQL | undefined,
    values: Partial<typeof locationReminders.$inferInsert>,
  ): boolean {
    const { changes } = this.#db
      .update(locationReminders)
      .set(values)
      .where(and(eq(locationReminders.familyId, familyId), which))
      .run();
    return changes > 0;
  }
}

function columnsOf(reminder: Reminder) {
  const { subjectId, text, when, place, repeat, link, status, setAt } = reminder;
  return {
    subjectMemberId: subjectId,
    text,
    when,
    placeId: place.kind === "place" ? place.placeId : null,
    anyPlaceIcon: place.kind === "any" ? place.icon : null,
    repeat,
    linkModule: link?.module ?? null,
    linkItemId: link?.itemId ?? null,
    status,
    setAt,
    lastCameAt: reminder.lastCameAt,
    notYetToldPlaceId: reminder.notYetToldPlaceId,
  };
}

function reminderOf(row: typeof locationReminders.$inferSelect): Reminder {
  return {
    id: row.id,
    ownerId: row.memberId,
    subjectId: row.subjectMemberId,
    text: row.text,
    when: row.when,
    place: placeOf(row),
    repeat: row.repeat,
    link:
      row.linkModule === null || row.linkItemId === null
        ? null
        : { module: row.linkModule, itemId: row.linkItemId },
    status: row.status,
    setAt: row.setAt,
    lastCameAt: row.lastCameAt,
    notYetToldPlaceId: row.notYetToldPlaceId,
  };
}

/** The table's check holds exactly one of the two. */
function placeOf(row: typeof locationReminders.$inferSelect): ReminderPlace {
  if (row.placeId !== null) return { kind: "place", placeId: row.placeId };
  if (row.anyPlaceIcon !== null) return { kind: "any", icon: row.anyPlaceIcon };
  throw new Error(`Reminder ${row.id} has no place.`);
}

export class SqliteOwnReminderConsentRepository implements OwnReminderConsentRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  onSince(familyId: string, memberId: string): Date | null {
    const row = this.#db
      .select({ since: locationOwnReminderConsents.since })
      .from(locationOwnReminderConsents)
      .where(ownConsent(familyId, memberId))
      .get();
    return row?.since ?? null;
  }

  /** One on already keeps the moment it was switched on. */
  switchOn(familyId: string, memberId: string, at: Date): void {
    this.#db
      .insert(locationOwnReminderConsents)
      .values({ familyId, memberId, since: at })
      .onConflictDoNothing()
      .run();
  }

  switchOff(familyId: string, memberId: string): void {
    this.#db.delete(locationOwnReminderConsents).where(ownConsent(familyId, memberId)).run();
  }
}

function ownConsent(familyId: string, memberId: string): SQL | undefined {
  return and(
    eq(locationOwnReminderConsents.familyId, familyId),
    eq(locationOwnReminderConsents.memberId, memberId),
  );
}

export class SqliteReminderPhoneRepository implements ReminderPhoneRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): readonly ReminderPhone[] {
    return this.#db
      .select({
        sessionId: locationReminderPhones.sessionId,
        memberId: locationReminderPhones.memberId,
        canSend: locationReminderPhones.canSend,
        toldToSend: locationReminderPhones.toldToSend,
        canSendForConnections: locationReminderPhones.canSendForConnections,
        toldToSendForConnections: locationReminderPhones.toldToSendForConnections,
      })
      .from(locationReminderPhones)
      .where(eq(locationReminderPhones.familyId, familyId))
      .all();
  }

  save(familyId: string, phone: ReminderPhone): void {
    const { sessionId, ...values } = phone;
    this.#db
      .insert(locationReminderPhones)
      .values({ familyId, sessionId, ...values })
      .onConflictDoUpdate({
        target: [locationReminderPhones.familyId, locationReminderPhones.sessionId],
        set: values,
      })
      .run();
  }

  told(familyId: string, sessionId: string, toSend: ToldToSend): boolean {
    const { changes } = this.#db
      .update(locationReminderPhones)
      .set({
        toldToSend: toSend.ownReminders,
        toldToSendForConnections: toSend.connections,
      })
      .where(
        and(
          eq(locationReminderPhones.familyId, familyId),
          eq(locationReminderPhones.sessionId, sessionId),
          or(
            ne(locationReminderPhones.toldToSend, toSend.ownReminders),
            ne(locationReminderPhones.toldToSendForConnections, toSend.connections),
          ),
        ),
      )
      .run();
    return changes > 0;
  }

  delete(familyId: string, sessionIds: readonly string[]): void {
    if (sessionIds.length === 0) return;
    this.#db
      .delete(locationReminderPhones)
      .where(
        and(
          eq(locationReminderPhones.familyId, familyId),
          inArray(locationReminderPhones.sessionId, [...sessionIds]),
        ),
      )
      .run();
  }
}
