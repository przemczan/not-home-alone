import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lt, lte, min, notExists, notInArray, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type {
  AfterTry,
  ListedDelivery,
  Outbox,
  OutboxEvent,
  TryResult,
  WaitingDelivery,
  WaitingScope,
} from "../../ports/outbox.ts";
import { webhookDeliveries as deliveries, webhookOutbox } from "./schema.ts";

type DeliveryRow = typeof deliveries.$inferInsert;

/** SQLite takes an offset only after a limit. */
const ALL_THE_REST = Number.MAX_SAFE_INTEGER;

/** What a row that waits no more has, whatever its last try was. */
function givenUp(at: Date) {
  return { state: "given-up", nextTryAt: null, finishedAt: at } as const;
}

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteOutbox implements Outbox {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(event: OutboxEvent, webhookIds: readonly string[]): void {
    this.#insert(
      event,
      webhookIds.map((webhookId) => ({
        ...newDelivery(event, webhookId),
        state: "waiting",
        tries: 0,
        nextTryAt: event.happenedAt,
      })),
    );
  }

  addTest(event: OutboxEvent, webhookId: string, result: TryResult, isDelivered: boolean): void {
    this.#insert(event, [
      {
        ...newDelivery(event, webhookId),
        ...afterTry(result, { state: isDelivered ? "delivered" : "given-up" }),
        tries: 1,
      },
    ]);
  }

  giveUpOldest(familyId: string, webhookId: string, mostWaiting: number, at: Date): void {
    const pastTheMost = this.#db
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(and(isWaiting(familyId), eq(deliveries.webhookId, webhookId)))
      .orderBy(desc(deliveries.createdAt), desc(sql`rowid`))
      .limit(ALL_THE_REST)
      .offset(mostWaiting);
    this.#db.update(deliveries).set(givenUp(at)).where(inArray(deliveries.id, pastTheMost)).run();
  }

  webhooksWithDue(familyId: string, now: Date): readonly string[] {
    return this.#db
      .selectDistinct({ webhookId: deliveries.webhookId })
      .from(deliveries)
      .where(and(isWaiting(familyId), lte(deliveries.nextTryAt, now)))
      .all()
      .map(({ webhookId }) => webhookId);
  }

  nextDue(familyId: string, webhookId: string, now: Date): WaitingDelivery | undefined {
    const row = this.#db
      .select({
        id: deliveries.id,
        webhookId: deliveries.webhookId,
        tries: deliveries.tries,
        event: webhookOutbox,
      })
      .from(deliveries)
      .innerJoin(webhookOutbox, eq(webhookOutbox.id, deliveries.outboxId))
      .where(
        and(
          isWaiting(familyId),
          eq(deliveries.webhookId, webhookId),
          lte(deliveries.nextTryAt, now),
        ),
      )
      .orderBy(asc(deliveries.nextTryAt), asc(sql`${deliveries}.rowid`))
      .limit(1)
      .get();
    if (row === undefined) return undefined;
    const { eventType, about, aboutPlaceId, ...event } = row.event;
    const [memberId] = about;
    return {
      ...row,
      event: {
        ...event,
        type: eventType,
        about:
          memberId === undefined || aboutPlaceId === null
            ? null
            : { memberId, placeId: aboutPlaceId },
      },
    };
  }

  nextTryAt(familyId: string, exceptWebhookIds: readonly string[]): Date | undefined {
    const row = this.#db
      .select({ at: min(deliveries.nextTryAt) })
      .from(deliveries)
      .where(and(isWaiting(familyId), notInArray(deliveries.webhookId, [...exceptWebhookIds])))
      .get();
    return row?.at ?? undefined;
  }

  saveTry(familyId: string, deliveryId: string, result: TryResult, after: AfterTry): boolean {
    const { changes } = this.#db
      .update(deliveries)
      .set({ ...afterTry(result, after), tries: sql`${deliveries.tries} + 1` })
      .where(and(isWaiting(familyId), eq(deliveries.id, deliveryId)))
      .run();
    return changes === 1;
  }

  giveUp(familyId: string, deliveryId: string, at: Date): void {
    this.#db
      .update(deliveries)
      .set(givenUp(at))
      .where(and(isWaiting(familyId), eq(deliveries.id, deliveryId)))
      .run();
  }

  giveUpWaiting(familyId: string, { webhookId, moduleKey }: WaitingScope, at: Date): void {
    const ofModule =
      moduleKey === undefined
        ? undefined
        : inArray(
            deliveries.outboxId,
            this.#db
              .select({ id: webhookOutbox.id })
              .from(webhookOutbox)
              .where(
                and(eq(webhookOutbox.familyId, familyId), eq(webhookOutbox.moduleKey, moduleKey)),
              ),
          );
    this.#db
      .update(deliveries)
      .set(givenUp(at))
      .where(
        and(
          isWaiting(familyId),
          webhookId === undefined ? undefined : eq(deliveries.webhookId, webhookId),
          ofModule,
        ),
      )
      .run();
  }

  latest(familyId: string, webhookId: string, most: number): readonly ListedDelivery[] {
    return this.#db
      .select({
        id: deliveries.id,
        eventType: webhookOutbox.eventType,
        createdAt: deliveries.createdAt,
        state: deliveries.state,
        tries: deliveries.tries,
        status: deliveries.status,
        failure: deliveries.failure,
        lastTriedAt: deliveries.lastTriedAt,
        nextTryAt: deliveries.nextTryAt,
      })
      .from(deliveries)
      .innerJoin(webhookOutbox, eq(webhookOutbox.id, deliveries.outboxId))
      .where(and(eq(deliveries.familyId, familyId), eq(deliveries.webhookId, webhookId)))
      .orderBy(desc(deliveries.createdAt), desc(sql`${deliveries}.rowid`))
      .limit(most)
      .all();
  }

  deleteFinishedBefore(familyId: string, before: Date): void {
    this.#db
      .delete(deliveries)
      .where(and(eq(deliveries.familyId, familyId), lt(deliveries.finishedAt, before)))
      .run();
    // An ended webhook took its deliveries with it, so an event of any age may have none left.
    this.#db
      .delete(webhookOutbox)
      .where(
        and(
          eq(webhookOutbox.familyId, familyId),
          notExists(
            this.#db
              .select({ id: deliveries.id })
              .from(deliveries)
              .where(eq(deliveries.outboxId, webhookOutbox.id)),
          ),
        ),
      )
      .run();
  }

  #insert({ type, about, ...event }: OutboxEvent, rows: readonly DeliveryRow[]): void {
    this.#db
      .insert(webhookOutbox)
      .values({
        ...event,
        eventType: type,
        about: about === null ? [] : [about.memberId],
        aboutPlaceId: about?.placeId ?? null,
      })
      .run();
    this.#db
      .insert(deliveries)
      .values([...rows])
      .run();
  }
}

function isWaiting(familyId: string) {
  return and(eq(deliveries.familyId, familyId), eq(deliveries.state, sql`'waiting'`));
}

function newDelivery({ id, familyId, happenedAt }: OutboxEvent, webhookId: string) {
  return { id: randomUUID(), familyId, outboxId: id, webhookId, createdAt: happenedAt };
}

function afterTry({ at, status, failure }: TryResult, after: AfterTry) {
  return {
    status,
    failure,
    lastTriedAt: at,
    state: after.state,
    nextTryAt: after.state === "waiting" ? after.nextTryAt : null,
    finishedAt: after.state === "waiting" ? null : at,
  };
}
