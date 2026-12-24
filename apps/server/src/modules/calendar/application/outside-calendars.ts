import { randomUUID } from "node:crypto";
import { RateLimiter } from "../../../platform/http/rate-limit.ts";
import type { OutgoingFetch } from "../../../platform/outgoing-requests/outgoing-fetch.ts";
import {
  OutsideCalendarActionNotAllowed,
  OutsideCalendarLinkNotAllowed,
  OutsideCalendarNotFound,
  OutsideCalendarRefreshesLimited,
  TooManyOutsideCalendars,
} from "../domain/errors.ts";
import { mayDelete, mayEdit, mayMake, maySee, mayShare } from "../domain/event-permissions.ts";
import {
  mayReplaceLink,
  type OutsideCalendar,
  type OutsideCalendarColour,
} from "../domain/outside-calendar.ts";
import type { Clock } from "../ports/clock.ts";
import type { LinkSeal } from "../ports/link-seal.ts";
import type { Members, NamedMember } from "../ports/members.ts";
import type { OutsideCalendarChanges } from "../ports/outside-calendar-changes.ts";
import type { OutsideCalendarRepository } from "../ports/outside-calendar-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { OutsideCalendarRefreshes } from "./outside-calendar-refreshes.ts";

const MINUTE_MS = 60 * 1000;
/** Refreshes a member may ask of one calendar; the hourly one and a new link's don't count. */
const REFRESHES_ALLOWED = [
  { limit: 2, windowMs: MINUTE_MS },
  { limit: 10, windowMs: 60 * MINUTE_MS },
];

/** An outside calendar as one member has it. */
export interface ShownOutsideCalendar {
  readonly calendar: OutsideCalendar;
  readonly owner: NamedMember;
  /** Whether the member hides it from themselves. */
  readonly hidden: boolean;
  readonly refreshing: boolean;
}

export interface NewOutsideCalendar {
  readonly link: string;
  readonly name: string;
  readonly colour: OutsideCalendarColour;
  readonly private: boolean;
}

/** What to change; a field left out stays. */
export interface OutsideCalendarEdit {
  readonly link?: string | undefined;
  readonly name?: string | undefined;
  readonly colour?: OutsideCalendarColour | undefined;
}

export interface OutsideCalendarsDependencies {
  readonly calendars: OutsideCalendarRepository;
  readonly transactions: TransactionRunner;
  readonly links: LinkSeal;
  readonly outgoingFetch: Pick<OutgoingFetch, "fetchableUrl">;
  readonly refreshes: Pick<OutsideCalendarRefreshes, "request" | "isRefreshing">;
  readonly members: Pick<Members, "find" | "namesOf">;
  readonly changes: OutsideCalendarChanges;
  readonly clock: Clock;
  /** The most a family has. */
  readonly most: number;
}

/**
 * What members do with outside calendars (docs/calendar/decisions/0014-outside-calendars.md). Each
 * method throws `OutsideCalendarNotFound` for a calendar the actor doesn't see and
 * `OutsideCalendarActionNotAllowed` for what isn't theirs to do.
 */
export class OutsideCalendars {
  readonly #dependencies: OutsideCalendarsDependencies;
  readonly #refreshesAsked: RateLimiter;

  constructor(dependencies: OutsideCalendarsDependencies) {
    this.#dependencies = dependencies;
    this.#refreshesAsked = new RateLimiter(REFRESHES_ALLOWED, dependencies.clock);
  }

  /** The calendars the actor sees, hidden ones too, by name. */
  list(actor: Actor): ShownOutsideCalendar[] {
    const seen = this.#dependencies.calendars
      .list(actor.familyId)
      .filter((calendar) => maySee(actor, calendar));
    return this.#shown(actor, seen).toSorted(
      (one, other) =>
        one.calendar.name.localeCompare(other.calendar.name) ||
        (one.calendar.id < other.calendar.id ? -1 : 1),
    );
  }

  /** Throws `OutsideCalendarLinkNotAllowed` and `TooManyOutsideCalendars`. */
  add(actor: Actor, added: NewOutsideCalendar): ShownOutsideCalendar {
    const { calendars, transactions, links, clock, most } = this.#dependencies;
    requireAllowed(mayMake(actor), "add");
    this.#requireFetchable(added.link);
    const id = randomUUID();
    const calendar: OutsideCalendar = {
      id,
      familyId: actor.familyId,
      ownerId: actor.memberId,
      private: added.private,
      name: added.name,
      colour: added.colour,
      sealedLink: links.seal(added.link, id),
      etag: null,
      lastModified: null,
      lastAttemptAt: null,
      lastUpdatedAt: null,
      lastExpandedAt: null,
      expandedTimeZone: null,
      lastError: null,
      skippedEvents: 0,
      createdAt: clock.now(),
    };
    transactions.run(() => {
      if (calendars.list(actor.familyId).length >= most) throw new TooManyOutsideCalendars(most);
      calendars.add(calendar);
    });
    return this.#refreshed(actor, calendar);
  }

  /** Throws `OutsideCalendarLinkNotAllowed`; changes nothing when any part isn't allowed. */
  change(
    actor: Actor,
    id: string,
    { link, name, colour }: OutsideCalendarEdit,
  ): ShownOutsideCalendar {
    const { calendars, transactions, links, members, changes } = this.#dependencies;
    const calendar = transactions.run(() => {
      const before = this.#seen(actor, id);
      requireAllowed(mayEdit(actor, before), "change");
      if (link !== undefined) {
        const ownerHasLeft = members.find(before.ownerId) === undefined;
        requireAllowed(mayReplaceLink(actor, before, ownerHasLeft), "replace the link of");
        this.#requireFetchable(link);
      }
      const changed = {
        name: name ?? before.name,
        colour: colour ?? before.colour,
        ...(link === undefined
          ? {}
          : { sealedLink: links.seal(link, id), etag: null, lastModified: null, lastError: null }),
      };
      calendars.update(actor.familyId, id, changed);
      return { ...before, ...changed };
    });
    if (link !== undefined) return this.#refreshed(actor, calendar);
    changes.changed(calendar);
    return this.#shownOne(actor, calendar);
  }

  remove(actor: Actor, id: string): void {
    const { calendars, transactions, changes } = this.#dependencies;
    const removed = transactions.run(() => {
      const calendar = this.#seen(actor, id);
      requireAllowed(mayDelete(actor, calendar), "remove");
      calendars.delete(actor.familyId, id);
      return calendar;
    });
    changes.changed(removed);
  }

  /** Shares the actor's private calendar for good; a shared one stays as it is. */
  share(actor: Actor, id: string): ShownOutsideCalendar {
    const { calendars, transactions, changes } = this.#dependencies;
    const shared = transactions.run(() => {
      const calendar = this.#seen(actor, id);
      requireAllowed(mayShare(actor, calendar), "share");
      calendars.update(actor.familyId, id, { private: false });
      return { ...calendar, private: false };
    });
    changes.changed(shared);
    return this.#shownOne(actor, shared);
  }

  /** Throws `OutsideCalendarRefreshesLimited`; one already on its way isn't asked for again. */
  refresh(actor: Actor, id: string): ShownOutsideCalendar {
    const calendar = this.#seen(actor, id);
    requireAllowed(mayEdit(actor, calendar), "refresh");
    if (this.#dependencies.refreshes.isRefreshing(id)) return this.#shownOne(actor, calendar);
    const retryAfterMs = this.#refreshesAsked.retryAfterMs(id);
    if (retryAfterMs > 0) throw new OutsideCalendarRefreshesLimited(retryAfterMs);
    this.#refreshesAsked.record(id);
    return this.#refreshed(actor, calendar);
  }

  /** Hides the calendar from the actor alone, or shows it to them again. */
  setHidden(actor: Actor, id: string, hidden: boolean): ShownOutsideCalendar {
    const { calendars, changes } = this.#dependencies;
    const calendar = this.#seen(actor, id);
    calendars.setHidden(actor.familyId, actor.memberId, id, hidden);
    changes.hiddenChanged(id, actor.memberId);
    return this.#shownOne(actor, calendar);
  }

  /** Asks for the calendar's refresh and tells the screens it waits for one. */
  #refreshed(actor: Actor, calendar: OutsideCalendar): ShownOutsideCalendar {
    const { refreshes, changes } = this.#dependencies;
    refreshes.request(calendar);
    changes.changed(calendar);
    return this.#shownOne(actor, calendar);
  }

  #seen(actor: Actor, id: string): OutsideCalendar {
    const calendar = this.#dependencies.calendars.find(actor.familyId, id);
    if (calendar === undefined || !maySee(actor, calendar)) throw new OutsideCalendarNotFound();
    return calendar;
  }

  #requireFetchable(link: string): void {
    if (this.#dependencies.outgoingFetch.fetchableUrl(link) === undefined) {
      throw new OutsideCalendarLinkNotAllowed();
    }
  }

  #shownOne(actor: Actor, calendar: OutsideCalendar): ShownOutsideCalendar {
    const [shown] = this.#shown(actor, [calendar]);
    if (shown === undefined) throw new OutsideCalendarNotFound();
    return shown;
  }

  #shown(actor: Actor, shown: readonly OutsideCalendar[]): ShownOutsideCalendar[] {
    const { calendars, members, refreshes } = this.#dependencies;
    const hidden = calendars.hiddenBy(actor.familyId, actor.memberId);
    const ownerIds = [...new Set(shown.map((calendar) => calendar.ownerId))];
    const owners = members.namesOf(actor.familyId, ownerIds);
    return shown.map((calendar) => ({
      calendar,
      owner: owners.get(calendar.ownerId) ?? {
        memberId: calendar.ownerId,
        displayName: "",
        removed: true,
      },
      hidden: hidden.has(calendar.id),
      refreshing: refreshes.isRefreshing(calendar.id),
    }));
  }
}

function requireAllowed(
  allowed: boolean,
  action: ConstructorParameters<typeof OutsideCalendarActionNotAllowed>[0],
): void {
  if (!allowed) throw new OutsideCalendarActionNotAllowed(action);
}
