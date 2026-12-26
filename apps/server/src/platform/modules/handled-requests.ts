import { and, eq, gt, lte } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { handledRequests } from "../database/schema.ts";

/** How long a repeat is recognised. */
const REMEMBERED_FOR_MS = 24 * 60 * 60 * 1000;

/** A request a connection sent with an `Idempotency-Key`. */
export interface RepeatableRequest {
  readonly connectionId: string;
  /** The route's `operationId`. */
  readonly operationId: string;
  readonly key: string;
}

export interface HandledRequestsDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
}

/** The connections' requests handled in the last day, so a repeat of one does nothing. */
export class HandledRequests {
  readonly #dependencies: HandledRequestsDependencies;

  constructor(dependencies: HandledRequestsDependencies) {
    this.#dependencies = dependencies;
  }

  /** What the request was answered; undefined when it wasn't handled in the last day. */
  find(request: RepeatableRequest): { readonly result: string | null } | undefined {
    const { db, familyId } = this.#dependencies;
    return db
      .select({ result: handledRequests.result })
      .from(handledRequests)
      .where(
        and(
          eq(handledRequests.familyId, familyId),
          eq(handledRequests.connectionId, request.connectionId),
          eq(handledRequests.operationId, request.operationId),
          eq(handledRequests.key, request.key),
          gt(handledRequests.handledAt, this.#forgottenUpTo()),
        ),
      )
      .get();
  }

  /** Keeps the answer, over that of a request with the same key more than a day ago. */
  record(request: RepeatableRequest, result: string | null): void {
    const { db, familyId, clock } = this.#dependencies;
    const { connectionId, operationId, key } = request;
    const handledAt = clock.now();
    db.insert(handledRequests)
      .values({ familyId, connectionId, operationId, key, result, handledAt })
      .onConflictDoUpdate({
        target: [
          handledRequests.familyId,
          handledRequests.connectionId,
          handledRequests.operationId,
          handledRequests.key,
        ],
        set: { result, handledAt },
      })
      .run();
  }

  /** Deletes what no repeat is recognised by any more; the server runs it every hour. */
  removeOld(): void {
    const { db, familyId } = this.#dependencies;
    db.delete(handledRequests)
      .where(
        and(
          eq(handledRequests.familyId, familyId),
          lte(handledRequests.handledAt, this.#forgottenUpTo()),
        ),
      )
      .run();
  }

  #forgottenUpTo(): Date {
    return new Date(this.#dependencies.clock.now().getTime() - REMEMBERED_FOR_MS);
  }
}
