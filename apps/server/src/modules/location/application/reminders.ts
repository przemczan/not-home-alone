import { randomUUID } from "node:crypto";
import {
  OwnReminderNeedsEdit,
  PlaceNotFound,
  ReminderLinkNotAvailable,
  ReminderNotFound,
  ReminderPersonNotAllowed,
  TooManyReminders,
} from "../domain/errors.ts";
import {
  REMINDERS_SET_MAX,
  type Reminder,
  type ReminderLink,
  type ReminderPlace,
} from "../domain/reminders.ts";
import { canShare } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LinkedItems } from "../ports/linked-items.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { FamilySharing } from "./family-sharing.ts";
import type { LocationSettling } from "./location-settling.ts";
import { memberOf } from "./own-sharing.ts";
import type { ReminderOwner, ReminderView, ReminderViews } from "./reminder-views.ts";

/** What the owner chooses of a reminder. */
export interface ReminderChoice {
  readonly text: string;
  readonly subjectId: string;
  readonly when: "arrive" | "leave";
  readonly place: ReminderPlace;
  readonly repeat: "once" | "every-time";
  readonly link: ReminderLink | null;
}

/** The fields to change; one left out stays as it is. */
export type ReminderChange = {
  readonly [Field in keyof ReminderChoice]?: ReminderChoice[Field] | undefined;
};

export interface OwnRemindersDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly places: Pick<PlaceRepository, "find">;
  readonly reminders: ReminderRepository;
  readonly linkedItems: LinkedItems;
  readonly views: ReminderViews;
  readonly transactions: TransactionRunner;
  readonly settling: Pick<LocationSettling, "settleMember">;
  readonly changes: LocationChanges;
  readonly notifications: Pick<LocationNotifications, "reminderDeleted">;
  readonly clock: Clock;
}

/**
 * A member's own reminders at a place, which nobody else reads or changes: another member's is
 * answered as unknown (docs/location/reminders.md).
 */
export class OwnReminders {
  readonly #dependencies: OwnRemindersDependencies;

  constructor(dependencies: OwnRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  /** Those not working first, then those set, then those that came; the newest first in each. */
  list(owner: ReminderOwner): readonly ReminderView[] {
    const { reminders, views, clock } = this.#dependencies;
    const listed = views.of(owner, reminders.listOf(owner.familyId, owner.memberId), clock.now());
    return listed.toSorted(
      (a, b) => groupOrder(a) - groupOrder(b) || newestAt(b.reminder) - newestAt(a.reminder),
    );
  }

  /**
   * Throws `OwnReminderNeedsEdit` for one about an owner with view alone, `ReminderPersonNotAllowed`
   * for someone their map doesn't show, `PlaceNotFound`, `ReminderLinkNotAvailable` and
   * `TooManyReminders`.
   */
  add(owner: ReminderOwner, choice: ReminderChoice): ReminderView {
    const { reminders, clock } = this.#dependencies;
    return this.#changing(owner, () => {
      this.#checkSubject(owner, choice.subjectId);
      this.#checkPlace(owner, choice.place);
      this.#checkLink(owner, choice.link);
      this.#checkRoom(owner);
      const reminder: Reminder = {
        ...choice,
        id: randomUUID(),
        ownerId: owner.memberId,
        status: "set",
        setAt: clock.now(),
        lastCameAt: null,
        notYetToldPlaceId: null,
      };
      reminders.add(owner.familyId, reminder);
      return reminder;
    });
  }

  /**
   * Changes the fields given. A person, place or link that stays as it is isn't checked again, so
   * one that can't work any more can still be edited. Throws as {@link add}, and `ReminderNotFound`.
   */
  change(owner: ReminderOwner, reminderId: string, change: ReminderChange): ReminderView {
    const { reminders, clock } = this.#dependencies;
    return this.#changing(owner, () => {
      const before = this.#find(owner, reminderId);
      const after = changedReminder(before, change);
      const movesPerson = after.subjectId !== before.subjectId;
      const movesPlace = !isSamePlace(after.place, before.place);
      if (movesPerson || after.subjectId === owner.memberId) {
        this.#checkSubject(owner, after.subjectId);
      }
      if (movesPlace) this.#checkPlace(owner, after.place);
      if (!isSameLink(after.link, before.link)) this.#checkLink(owner, after.link);
      const reminder: Reminder =
        movesPerson || movesPlace || after.when !== before.when
          ? { ...after, setAt: clock.now(), notYetToldPlaceId: null }
          : after;
      reminders.change(owner.familyId, reminder);
      return reminder;
    });
  }

  /** Sets one that came again, from now on; one already set stays as it is. */
  setAgain(owner: ReminderOwner, reminderId: string): ReminderView {
    const { reminders, clock } = this.#dependencies;
    return this.#changing(owner, () => {
      const before = this.#find(owner, reminderId);
      if (before.status === "set") return before;
      if (before.subjectId === owner.memberId) this.#checkSubject(owner, before.subjectId);
      this.#checkRoom(owner);
      const reminder: Reminder = {
        ...before,
        status: "set",
        setAt: clock.now(),
        notYetToldPlaceId: null,
      };
      reminders.change(owner.familyId, reminder);
      return reminder;
    });
  }

  delete(owner: ReminderOwner, reminderId: string): void {
    const { reminders, transactions, settling, changes, notifications, clock } = this.#dependencies;
    const { familyId, memberId } = owner;
    transactions.run(() => {
      if (!reminders.delete(familyId, memberId, reminderId, clock.now())) {
        throw new ReminderNotFound();
      }
    });
    settling.settleMember(familyId, memberId);
    changes.remindersChanged(memberId);
    notifications.reminderDeleted(reminderId);
  }

  /** Brings a deleted one back as it was; one that isn't deleted stays as it is. */
  restore(owner: ReminderOwner, reminderId: string): ReminderView {
    const { reminders } = this.#dependencies;
    return this.#changing(owner, () => {
      const isRestored = reminders.restore(owner.familyId, owner.memberId, reminderId);
      const reminder = this.#find(owner, reminderId);
      // Counted with it back in, so one over the most rolls the restoring back.
      if (isRestored && reminder.status === "set") this.#checkRoom(owner, 0);
      return reminder;
    });
  }

  #changing(owner: ReminderOwner, work: () => Reminder): ReminderView {
    const { transactions, settling, changes, views, clock } = this.#dependencies;
    const reminder = transactions.run(work);
    settling.settleMember(owner.familyId, owner.memberId);
    changes.remindersChanged(owner.memberId);
    const [view] = views.of(owner, [reminder], clock.now());
    if (view === undefined) throw new Error("A reminder has no view.");
    return view;
  }

  #find(owner: ReminderOwner, reminderId: string): Reminder {
    const { reminders } = this.#dependencies;
    const reminder = reminders.find(owner.familyId, owner.memberId, reminderId);
    if (reminder === undefined) throw new ReminderNotFound();
    return reminder;
  }

  #checkSubject(owner: ReminderOwner, subjectId: string): void {
    const { members, sharing, clock } = this.#dependencies;
    if (subjectId === owner.memberId) {
      if (!canShare(memberOf(members, owner))) throw new OwnReminderNeedsEdit();
      return;
    }
    const shown = sharing.shownOf(sharing.read(owner.familyId), subjectId, clock.now());
    if (!shown.has(owner.memberId)) throw new ReminderPersonNotAllowed(subjectId);
  }

  #checkPlace(owner: ReminderOwner, place: ReminderPlace): void {
    if (place.kind === "any") return;
    const { places } = this.#dependencies;
    if (places.find(owner.familyId, place.placeId) === undefined) throw new PlaceNotFound();
  }

  #checkLink(owner: ReminderOwner, link: ReminderLink | null): void {
    if (link === null) return;
    const { linkedItems } = this.#dependencies;
    if (!linkedItems.isAvailableTo(owner, link)) {
      throw new ReminderLinkNotAvailable();
    }
  }

  /** Whether that many more fit in with those set already. */
  #checkRoom(owner: ReminderOwner, more = 1): void {
    const set = this.#dependencies.reminders
      .listOf(owner.familyId, owner.memberId)
      .filter((reminder) => reminder.status === "set").length;
    if (set + more > REMINDERS_SET_MAX) throw new TooManyReminders(REMINDERS_SET_MAX);
  }
}

function groupOrder({ reminder, notWorking }: ReminderView): number {
  if (reminder.status === "came") return 2;
  return notWorking === null ? 1 : 0;
}

/** When a set one was set, and a used one came. */
function newestAt({ status, setAt, lastCameAt }: Reminder): number {
  return (status === "came" ? (lastCameAt ?? setAt) : setAt).getTime();
}

function changedReminder(before: Reminder, change: ReminderChange): Reminder {
  return {
    ...before,
    text: change.text ?? before.text,
    subjectId: change.subjectId ?? before.subjectId,
    when: change.when ?? before.when,
    place: change.place ?? before.place,
    repeat: change.repeat ?? before.repeat,
    link: change.link === undefined ? before.link : change.link,
  };
}

function isSamePlace(a: ReminderPlace, b: ReminderPlace): boolean {
  if (a.kind === "place") return b.kind === "place" && a.placeId === b.placeId;
  return b.kind === "any" && a.icon === b.icon;
}

function isSameLink(a: ReminderLink | null, b: ReminderLink | null): boolean {
  return a?.module === b?.module && a?.itemId === b?.itemId;
}
