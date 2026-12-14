import { FeedLinkNotFound, FeedLinksAdminOnly } from "../domain/errors.ts";
import type { Clock } from "../ports/clock.ts";
import type { FeedLink, FeedLinkRepository } from "../ports/feed-link-repository.ts";
import type { FeedSecrets } from "../ports/feed-secrets.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** The path a feed is fetched at, under the instance's origin, the token after it. */
const FEED_PATH = "/api/v1/calendar/feed/";

/** A link just made: the one time its address, with the secret, is answered. */
export interface MadeFeedLink {
  readonly url: string;
  /** The same address as `webcal://`, which opens a phone's calendar to add it. */
  readonly webcalUrl: string;
  readonly onlyTakingPart: boolean;
  readonly createdAt: Date;
}

/** The member's own link as later reads give it: never its address. */
export interface FeedLinkView {
  readonly onlyTakingPart: boolean;
  readonly createdAt: Date;
  readonly lastFetchedAt: Date | null;
}

/** A member's link as an admin sees it. */
export interface MemberFeedLinkView {
  readonly memberId: string;
  readonly displayName: string;
  readonly createdAt: Date;
  readonly lastFetchedAt: Date | null;
}

export interface FeedLinksDependencies {
  readonly links: FeedLinkRepository;
  readonly secrets: FeedSecrets;
  readonly members: Pick<Members, "namesOf">;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  /** Where members reach the instance, such as `https://family.example`. */
  readonly instanceOrigin: string;
}

/**
 * Each member's iCal feed link (docs/calendar/spec.md#the-ical-feed): a member makes, changes and
 * turns off their own; an admin lists everyone's and ends any. Only a new link's answer holds its
 * address, as only the secret's hash is kept
 * (docs/calendar/decisions/0013-ical-feed-as-built.md).
 */
export class FeedLinks {
  readonly #dependencies: FeedLinksDependencies;

  constructor(dependencies: FeedLinksDependencies) {
    this.#dependencies = dependencies;
  }

  /** Makes the caller a new link, ending their old one at once, in one transaction. */
  make(actor: Actor, onlyTakingPart: boolean): MadeFeedLink {
    const { links, secrets, transactions, clock, instanceOrigin } = this.#dependencies;
    const made = secrets.make();
    const createdAt = clock.now();
    transactions.run(() => {
      links.replace({
        id: made.id,
        familyId: actor.familyId,
        memberId: actor.memberId,
        secretHash: made.secretHash,
        onlyTakingPart,
        createdAt,
        lastFetchedAt: null,
      });
    });
    const url = `${instanceOrigin}${FEED_PATH}${made.token}.ics`;
    return {
      url,
      webcalUrl: url.replace(/^https?:\/\//, "webcal://"),
      onlyTakingPart,
      createdAt,
    };
  }

  /** The caller's link, or null with none. */
  readMine(actor: Actor): FeedLinkView | null {
    const link = this.#dependencies.links.ofMember(actor.familyId, actor.memberId);
    return link === undefined ? null : viewOf(link);
  }

  /** Sets whether the caller's link holds only the events they take part in; the link stays. */
  setOnlyTakingPart(actor: Actor, onlyTakingPart: boolean): FeedLinkView {
    const { links, transactions } = this.#dependencies;
    return transactions.run(() => {
      if (!links.setOnlyTakingPart(actor.familyId, actor.memberId, onlyTakingPart)) {
        throw new FeedLinkNotFound();
      }
      const link = links.ofMember(actor.familyId, actor.memberId);
      if (link === undefined) throw new FeedLinkNotFound();
      return viewOf(link);
    });
  }

  /** Ends the caller's link with no new one; with none, nothing changes. */
  turnOff(actor: Actor): void {
    this.#dependencies.links.delete(actor.familyId, actor.memberId);
  }

  /** Every member's link, by display name; an admin's alone. */
  list(actor: Actor): MemberFeedLinkView[] {
    if (!actor.isAdmin) throw new FeedLinksAdminOnly();
    const { links, members } = this.#dependencies;
    const all = links.list(actor.familyId);
    const names = members.namesOf(
      actor.familyId,
      all.map((link) => link.memberId),
    );
    return all
      .map((link) => ({
        memberId: link.memberId,
        displayName: names.get(link.memberId)?.displayName ?? "",
        createdAt: link.createdAt,
        lastFetchedAt: link.lastFetchedAt,
      }))
      .toSorted(
        (one, other) =>
          one.displayName.localeCompare(other.displayName) ||
          one.memberId.localeCompare(other.memberId),
      );
  }

  /** Ends a member's link at once; an admin's alone. */
  endMember(actor: Actor, memberId: string): void {
    if (!actor.isAdmin) throw new FeedLinksAdminOnly();
    if (!this.#dependencies.links.delete(actor.familyId, memberId)) throw new FeedLinkNotFound();
  }
}

function viewOf(link: FeedLink): FeedLinkView {
  return {
    onlyTakingPart: link.onlyTakingPart,
    createdAt: link.createdAt,
    lastFetchedAt: link.lastFetchedAt,
  };
}
