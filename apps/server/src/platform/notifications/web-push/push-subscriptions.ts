import { randomUUID } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../database/open.ts";
import { pushSubscriptions } from "../../database/schema.ts";
import type { CheckedPushSubscription, PushSubscriptionKind } from "./push-endpoint.ts";

/** A device's push subscription, one per session. */
export interface PushSubscriptionRecord {
  readonly id: string;
  readonly memberId: string;
  readonly sessionId: string;
  readonly kind: PushSubscriptionKind;
  readonly endpoint: string;
  readonly p256dh: Buffer;
  readonly auth: Buffer;
  readonly createdAt: Date;
  readonly lastSentAt: Date | null;
}

export interface PushSubscriptionsDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
}

/** The family's push subscriptions (docs/notifications/decisions/0005-web-push.md). */
export class PushSubscriptions {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: PushSubscriptionsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  /**
   * Makes the subscription the session's only one: it replaces the session's earlier one, and an
   * endpoint another session had moves to this session and member.
   */
  upsertForSession(
    memberId: string,
    sessionId: string,
    kind: PushSubscriptionKind,
    subscription: CheckedPushSubscription,
  ): void {
    this.#db.transaction((tx) => {
      tx.delete(pushSubscriptions)
        .where(
          or(
            eq(pushSubscriptions.sessionId, sessionId),
            eq(pushSubscriptions.endpoint, subscription.endpoint),
          ),
        )
        .run();
      tx.insert(pushSubscriptions)
        .values({
          id: randomUUID(),
          familyId: this.#familyId,
          memberId,
          sessionId,
          kind,
          endpoint: subscription.endpoint,
          p256dh: subscription.p256dh,
          auth: subscription.auth,
          createdAt: this.#clock.now(),
          lastSentAt: null,
        })
        .run();
    });
  }

  findForSession(sessionId: string): PushSubscriptionRecord | undefined {
    return this.#db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.familyId, this.#familyId),
          eq(pushSubscriptions.sessionId, sessionId),
        ),
      )
      .get();
  }

  /** Every subscription of these members, each device's once. */
  forMembers(memberIds: readonly string[]): readonly PushSubscriptionRecord[] {
    if (memberIds.length === 0) return [];
    return this.#db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.familyId, this.#familyId),
          inArray(pushSubscriptions.memberId, [...memberIds]),
        ),
      )
      .all();
  }

  removeForSession(sessionId: string): void {
    this.#db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.familyId, this.#familyId),
          eq(pushSubscriptions.sessionId, sessionId),
        ),
      )
      .run();
  }

  removeById(id: string): void {
    this.#db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.familyId, this.#familyId), eq(pushSubscriptions.id, id)))
      .run();
  }

  /** Deletes a removed member's subscriptions, in the removal's transaction. */
  removeForMember(tx: Db, familyId: string, memberId: string): void {
    tx.delete(pushSubscriptions)
      .where(
        and(eq(pushSubscriptions.familyId, familyId), eq(pushSubscriptions.memberId, memberId)),
      )
      .run();
  }

  /** Deletes the subscriptions whose session is none of `liveSessionIds`; answers how many. */
  removeOrphans(liveSessionIds: ReadonlySet<string>): number {
    const orphanIds = this.#db
      .select({ id: pushSubscriptions.id, sessionId: pushSubscriptions.sessionId })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.familyId, this.#familyId))
      .all()
      .filter((row) => !liveSessionIds.has(row.sessionId))
      .map((row) => row.id);
    if (orphanIds.length === 0) return 0;
    this.#db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, orphanIds)).run();
    return orphanIds.length;
  }

  markSent(id: string, at: Date): void {
    this.#db
      .update(pushSubscriptions)
      .set({ lastSentAt: at })
      .where(and(eq(pushSubscriptions.familyId, this.#familyId), eq(pushSubscriptions.id, id)))
      .run();
  }
}
