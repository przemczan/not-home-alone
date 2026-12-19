/** How long one renewal of an open map lasts; the map renews every minute while open. */
export const WATCH_LASTS_MS = 2 * 60 * 1000;

interface Watch {
  readonly familyId: string;
  readonly viewerId: string;
  readonly memberIds: ReadonlySet<string>;
  readonly until: Date;
}

/**
 * The open maps and the members each shows, kept in memory only, one per session: a map that stops
 * renewing is forgotten (docs/location/api.md#watching).
 */
export class Watching {
  readonly #watches = new Map<string, Watch>();

  /** Replaces what the session's map shows, for the next {@link WATCH_LASTS_MS}. */
  watch(
    sessionId: string,
    viewer: { readonly familyId: string; readonly memberId: string },
    memberIds: readonly string[],
    now: Date,
  ): void {
    this.#forgetEnded(now);
    if (memberIds.length === 0) {
      this.#watches.delete(sessionId);
      return;
    }
    this.#watches.set(sessionId, {
      familyId: viewer.familyId,
      viewerId: viewer.memberId,
      memberIds: new Set(memberIds),
      until: new Date(now.getTime() + WATCH_LASTS_MS),
    });
  }

  /** Whether an open map of one of the viewers, who may see the member now, shows the member. */
  isWatched(
    familyId: string,
    memberId: string,
    viewerIds: ReadonlySet<string>,
    now: Date,
  ): boolean {
    this.#forgetEnded(now);
    for (const watch of this.#watches.values()) {
      if (watch.familyId !== familyId || !viewerIds.has(watch.viewerId)) continue;
      if (watch.memberIds.has(memberId)) return true;
    }
    return false;
  }

  #forgetEnded(now: Date): void {
    for (const [sessionId, watch] of this.#watches) {
      if (watch.until <= now) this.#watches.delete(sessionId);
    }
  }
}
