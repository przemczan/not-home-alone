import {
  isEveryoneOut,
  isRecentHomeTransition,
  netHomeTransition,
  type HomeTransition,
} from "../domain/home-or-away.ts";
import { locationOffReason, type Position } from "../domain/positions.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { PhoneStateRepository } from "../ports/position-repository.ts";
import type { PlaceTransition } from "./place-presence.ts";
import type { HomeOrAwaySharer, WhoIsHome } from "./who-is-home.ts";

/** What connections hear of one member's new positions, to publish once they are stored. */
export interface HomeNews {
  readonly memberId: string;
  /** Each arrival home and leave worth telling, oldest first. */
  readonly transitions: readonly HomeTransition[];
  readonly everyone: { readonly news: "out" | "first-one-back"; readonly at: Date } | null;
  /** Every member the news of everyone tells something of. */
  readonly sharerIds: readonly string[];
}

/**
 * Works out what connections hear when a member who lets them know gets home or leaves
 * (docs/integrations/home-assistant.md#events). Only a position tells of it: a changed choice, a
 * pause or a moved Home changes the state silently.
 */
export class HomeEvents {
  readonly #whoIsHome: WhoIsHome;
  readonly #phoneStates: PhoneStateRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly whoIsHome: WhoIsHome;
    readonly phoneStates: PhoneStateRepository;
    readonly clock: Clock;
  }) {
    this.#whoIsHome = dependencies.whoIsHome;
    this.#phoneStates = dependencies.phoneStates;
    this.#clock = dependencies.clock;
  }

  /**
   * The news of the member's transitions, null for none. Runs in the transaction that stored their
   * positions and presence; `fixes` are the new ones, oldest first, and `before` the newest one
   * before them.
   */
  newsOf(
    familyId: string,
    memberId: string,
    placeTransitions: readonly PlaceTransition[],
    fixes: readonly Position[],
    before: Position | undefined,
  ): HomeNews | null {
    const transitions = placeTransitions.filter(({ place }) => place.isHome);
    if (transitions.length === 0) return null;
    const sharers = this.#whoIsHome.sharers(familyId);
    if (!sharers.some((sharer) => sharer.memberId === memberId)) return null;
    const now = this.#clock.now();
    const recent = transitions.filter((transition) => isRecentHomeTransition(transition, now));
    return {
      memberId,
      transitions: recent.map(({ kind, at }) => ({ kind, at })),
      everyone: this.#newsOfEveryone(
        { familyId, memberId },
        transitions,
        sharers,
        lastBefore(transitions, fixes) ?? before,
      ),
      sharerIds: sharers.map((sharer) => sharer.memberId),
    };
  }

  /** What the whole batch changed for everyone who shares it; `lastFix` is the one before it. */
  #newsOfEveryone(
    { familyId, memberId }: { readonly familyId: string; readonly memberId: string },
    transitions: readonly HomeTransition[],
    sharers: readonly HomeOrAwaySharer[],
    lastFix: Position | undefined,
  ): HomeNews["everyone"] {
    const net = netHomeTransition(transitions);
    const [first] = transitions;
    if (net === undefined || first === undefined) return null;
    if (!isRecentHomeTransition(net, this.#clock.now())) return null;
    const { at } = net;
    if (net.kind === "left") return isEveryoneOut(sharers) ? { news: "out", at } : null;
    // The first one back only if everyone was out till then, so the member too was known to be.
    const others = sharers.filter((sharer) => sharer.memberId !== memberId);
    const phone = this.#phoneStates.find(familyId, memberId);
    const wasKnownAway =
      lastFix !== undefined && locationOffReason(lastFix, phone, first.at) === null;
    return wasKnownAway && others.every(({ state }) => state === "away")
      ? { news: "first-one-back", at }
      : null;
  }
}

/** The newest of the fixes taken before the first transition. */
function lastBefore(
  [first]: readonly HomeTransition[],
  fixes: readonly Position[],
): Position | undefined {
  return first && fixes.findLast(({ recordedAt }) => recordedAt < first.at);
}

/** Tells connections the news; each hears only what every member it is about still lets it know. */
export function publishHomeNews(changes: LocationChanges, news: HomeNews): void {
  const { memberId, transitions, everyone, sharerIds } = news;
  for (const { kind, at } of transitions) {
    if (kind === "arrived") changes.memberGotHome(memberId, at);
    else changes.memberLeftHome(memberId, at);
  }
  if (everyone?.news === "out") changes.everyoneOut(sharerIds, everyone.at);
  if (everyone?.news === "first-one-back") changes.someoneHome(memberId, sharerIds, everyone.at);
}
