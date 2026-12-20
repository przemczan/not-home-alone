import { FeedLinkNotFound, FeedRequestsLimited } from "../domain/errors.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { FeedLink, FeedLinkRepository } from "../ports/feed-link-repository.ts";
import type { FeedSecrets } from "../ports/feed-secrets.ts";
import type { Member, Members } from "../ports/members.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import { buildFeed, type BuiltFeed } from "./build-feed.ts";
import type { FeedThrottle } from "./feed-throttle.ts";

/** How seldom a fetch is written down: the time shown is to the nearest 5 minutes. */
const FETCH_NOTED_EVERY_MS = 5 * 60 * 1000;

/** A feed request: the token in its path, from a client's address. */
export interface FeedFetch {
  readonly familyId: string;
  /** The token as the path carries it, `.ics` after it or not; any text, its shape unchecked. */
  readonly token: string;
  /** The key the client's address is limited by. */
  readonly address: string;
}

/** A feed fetched: the link's public id, for logs, and the feed. */
export interface FetchedFeed {
  readonly linkId: string;
  readonly feed: BuiltFeed;
}

export interface FetchFeedDependencies {
  readonly links: FeedLinkRepository;
  readonly secrets: FeedSecrets;
  readonly events: Pick<EventRepository, "seenFrom">;
  readonly members: Pick<Members, "find" | "list" | "permissionOf">;
  /** Events' place links, as LOCATION gives their titles. */
  readonly placeLinks: PlaceLinks;
  readonly throttle: FeedThrottle;
  readonly clock: Clock;
  /** The calendar's name in the phone. */
  readonly calendarName: string;
  /** The instance's host name, after `@` in every UID. */
  readonly host: string;
}

/**
 * A member's feed for whoever holds its link, with no session
 * (docs/calendar/decisions/0013-ical-feed-as-built.md), checked in this order: the address isn't
 * blocked; the link is known and its secret matches; its member is there, not disabled and may see
 * the calendar; the link isn't over its fetches. A wrong link counts against the address; a member
 * who may not see the calendar answers as a wrong link does, but the link isn't ended, so it works
 * again once they may.
 */
export class FetchFeed {
  readonly #dependencies: FetchFeedDependencies;

  constructor(dependencies: FetchFeedDependencies) {
    this.#dependencies = dependencies;
  }

  execute(request: FeedFetch): FetchedFeed {
    const { links, events, members, placeLinks, throttle, clock, calendarName, host } =
      this.#dependencies;
    const blocked = throttle.addressWaitMs(request.address);
    if (blocked > 0) throw new FeedRequestsLimited(blocked);

    const link = this.#matchingLink(request);
    if (link === undefined) {
      const blocking = throttle.wrongLink(request.address);
      if (blocking > 0) throw new FeedRequestsLimited(blocking);
      throw new FeedLinkNotFound();
    }
    const member = this.#seeing(link);
    if (member === undefined) throw new FeedLinkNotFound();

    const wait = throttle.fetched(link.id);
    if (wait > 0) throw new FeedRequestsLimited(wait);

    const now = clock.now();
    if (
      link.lastFetchedAt === null ||
      now.getTime() - link.lastFetchedAt.getTime() >= FETCH_NOTED_EVERY_MS
    ) {
      links.fetched(link.familyId, link.id, now);
    }
    const feed = buildFeed(
      { events, members, placeLinks },
      {
        familyId: link.familyId,
        memberId: link.memberId,
        role: member.role,
        onlyTakingPart: link.onlyTakingPart,
        calendarName,
        host,
        now,
      },
    );
    return { linkId: link.id, feed };
  }

  /** The link the token opens, or undefined for a malformed, unknown or ended one. */
  #matchingLink(request: FeedFetch): FeedLink | undefined {
    const { links, secrets } = this.#dependencies;
    const parsed = secrets.parse(request.token);
    if (parsed === undefined) return undefined;
    const link = links.find(request.familyId, parsed.id);
    if (link === undefined || !secrets.matches(parsed.secret, link.secretHash)) return undefined;
    return link;
  }

  /**
   * Defence in depth: whatever ends a link on a lost permission, the member must still be there,
   * enabled, and see the calendar now; the member, or undefined when they don't. Their being an
   * admin changes no permission.
   */
  #seeing(link: FeedLink): Member | undefined {
    const { members } = this.#dependencies;
    const member = members.find(link.memberId);
    if (member === undefined || member.disabled) return undefined;
    const permission = members.permissionOf({
      memberId: member.memberId,
      role: member.role,
      isAdmin: false,
    });
    return permission === "none" ? undefined : member;
  }
}
