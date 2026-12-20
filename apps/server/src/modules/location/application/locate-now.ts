import {
  LocateTooSoon,
  LocationMemberNotFound,
  NoPhoneToReach,
  NotSharedWithYou,
} from "../domain/errors.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocateLimit, LocateLog, LocatePush } from "../ports/locate-push.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { memberOf } from "./own-sharing.ts";

/** One ask per asker and member a minute (docs/location/decisions/0007-live-position-and-locate-now.md). */
export const LOCATE_ASKS_PER_MEMBER = { limit: 1, windowMs: 60 * 1000 } as const;

/**
 * "Locate now" (docs/location/api.md#locate-now): asks the phone of a member who shares with the
 * caller now for a fresh position, by a push of its own. The newer position answers it, as every
 * upload does; the request only says the phone was asked.
 */
export class LocateMember {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #push: LocatePush;
  readonly #limit: LocateLimit;
  readonly #log: LocateLog;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly push: LocatePush;
    readonly limit: LocateLimit;
    readonly log: LocateLog;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#push = dependencies.push;
    this.#limit = dependencies.limit;
    this.#log = dependencies.log;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `LocationMemberNotFound` for an unknown or removed member, `NotSharedWithYou` for one who
   * doesn't share with the caller now or the caller themselves, `LocateTooSoon` within a minute of
   * the caller's last ask about the member, and `NoPhoneToReach` when the member has no phone to
   * push to. Only an ask that reached a phone counts towards the minute: one answered
   * `NoPhoneToReach` pushed nothing, so the caller may ask again as soon as a phone signs in.
   */
  execute(actor: Actor, memberId: string): void {
    const caller = memberOf(this.#members, actor);
    if (this.#members.find(memberId) === undefined) throw new LocationMemberNotFound();
    const details = { askerId: caller.memberId, memberId };
    // The caller's own phone has nothing to tell them: it isn't on their map.
    const shown =
      memberId === caller.memberId
        ? undefined
        : this.#sharing
            .shownOf(this.#sharing.read(actor.familyId), memberId, this.#clock.now())
            .get(caller.memberId);
    if (shown?.kind !== "sharing") {
      this.#log.info(details, "Locate now refused: not shared with the asker");
      throw new NotSharedWithYou();
    }
    const key = `${caller.memberId}:${memberId}`;
    const retryAfterMs = this.#limit.retryAfterMs(key);
    if (retryAfterMs > 0) {
      this.#log.info({ ...details, retryAfterMs }, "Locate now refused: rate-limited");
      throw new LocateTooSoon(retryAfterMs);
    }
    const phones = this.#push.ask({ memberId, askerName: caller.displayName });
    if (phones === 0) {
      this.#log.info(details, "Locate now refused: no phone to reach");
      throw new NoPhoneToReach();
    }
    this.#limit.record(key);
    this.#log.info({ ...details, phones }, "Locate now pushed");
  }
}
