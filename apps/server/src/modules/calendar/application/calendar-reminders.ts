import {
  parseProfileBirthdayId,
  profileBirthdayId,
  turnsOn,
  type BirthdayDate,
} from "../domain/birthdays.ts";
import { effectiveReminders } from "../domain/effective-reminders.ts";
import type { EventSeries } from "../domain/event.ts";
import { eventPath } from "../domain/event-path.ts";
import { dateOf, localOf } from "../domain/event-time.ts";
import type { Occurrence } from "../domain/recurrence.ts";
import type { ReminderChoice, ReminderSettings } from "../domain/reminder-choices.ts";
import { nextBirthdayReminder, nextEventReminder } from "../domain/reminder-moment.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { OwnRemindersRepository } from "../ports/own-reminders-repository.ts";
import type { CalendarReminder, ReminderSchedule } from "../ports/reminder-schedule.ts";
import type { ReminderSettingsRepository } from "../ports/reminder-settings-repository.ts";
import type { TimeZones } from "../ports/time-zones.ts";

export interface CalendarRemindersDependencies {
  readonly events: EventRepository;
  readonly ownReminders: OwnRemindersRepository;
  readonly settings: ReminderSettingsRepository;
  readonly schedule: ReminderSchedule;
  readonly timeZones: TimeZones;
  readonly members: Pick<Members, "find" | "list">;
  readonly clock: Clock;
}

/** What a member's reminders are worked out with: their defaults and their own wall clock. */
interface MemberBasis {
  readonly memberId: string;
  readonly settings: ReminderSettings;
  readonly zone: string;
}

/** A birthday as its reminders need it: whose it is, with their name. */
interface BirthdayOf {
  readonly memberId: string;
  readonly displayName: string;
  readonly birthday: BirthdayDate;
}

/**
 * Keeps each member's next reminder of every event and birthday they see in step with the events,
 * their settings, their own reminders and their time zone
 * (docs/calendar/decisions/0011-reminders-as-built.md). Only the next moment is stored; the
 * notification types' `nextReminders` gives the one after once it fires. Every call runs inside
 * the caller's transaction, so the reminders roll back with the change they follow.
 */
export class CalendarReminders {
  readonly #dependencies: CalendarRemindersDependencies;

  constructor(dependencies: CalendarRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Replaces every member's reminders of the event with the next one of each who sees it: every
   * member for a shared event, its owner alone for a private one. A deleted event has none.
   */
  syncEvent(familyId: string, eventId: string): void {
    const { events, ownReminders, members, schedule, clock } = this.#dependencies;
    const series = events.find(familyId, eventId);
    if (series === undefined) {
      schedule.remove(eventId);
      return;
    }
    const own = ownReminders.forEvent(familyId, eventId);
    const now = clock.now();
    const reminders = viewersOf(series, members).flatMap((memberId) =>
      this.#nextOfEvent(series, this.#basisOf(familyId, memberId), own.get(memberId), now),
    );
    schedule.replace(eventId, reminders);
  }

  /** Re-times the member's reminder of the event alone, such as once their own on it changed. */
  syncEventFor(familyId: string, eventId: string, memberId: string): void {
    const { events, ownReminders, members, schedule, clock } = this.#dependencies;
    const series = events.find(familyId, eventId);
    const reminders =
      series === undefined || !viewersOf(series, members).includes(memberId)
        ? []
        : this.#nextOfEvent(
            series,
            this.#basisOf(familyId, memberId),
            ownReminders.find(familyId, eventId, memberId),
            clock.now(),
          );
    schedule.replace(eventId, reminders, [memberId]);
  }

  /**
   * Once "this and following" split a series: every member's own reminders on it are copied to
   * the new series, then both are re-timed.
   */
  seriesSplit(familyId: string, endedId: string, followingId: string): void {
    const { ownReminders, clock } = this.#dependencies;
    ownReminders.copyToSeries(familyId, endedId, followingId, clock.now());
    this.syncEvent(familyId, endedId);
    this.syncEvent(familyId, followingId);
  }

  /** Removes every reminder of the event, such as when its series is deleted. */
  removeEvent(eventId: string): void {
    this.#dependencies.schedule.remove(eventId);
  }

  /**
   * Re-times the member's reminders of every event and birthday they see, such as once their
   * settings, their time zone or their own reminders changed, or they joined.
   */
  syncMember(familyId: string, memberId: string): void {
    const { events, ownReminders, members, schedule, clock } = this.#dependencies;
    if (members.find(memberId) === undefined) return;
    const basis = this.#basisOf(familyId, memberId);
    const now = clock.now();
    for (const series of events.seenFrom(familyId, memberId, now)) {
      const own = ownReminders.find(familyId, series.event.id, memberId);
      schedule.replace(series.event.id, this.#nextOfEvent(series, basis, own, now), [memberId]);
    }
    for (const birthday of birthdaysOf(members)) {
      schedule.replace(
        profileBirthdayId(birthday.memberId),
        this.#nextOfBirthday(birthday, basis, now),
        [memberId],
      );
    }
  }

  /**
   * Replaces every member's reminders of the member's profile birthday, or removes them when they
   * have none, or are removed.
   */
  syncBirthday(familyId: string, birthdayMemberId: string): void {
    const { members, schedule, clock } = this.#dependencies;
    const itemId = profileBirthdayId(birthdayMemberId);
    const birthday = birthdaysOf(members).find((one) => one.memberId === birthdayMemberId);
    if (birthday === undefined) {
      schedule.remove(itemId);
      return;
    }
    const now = clock.now();
    const reminders = members
      .list()
      .flatMap((viewer) =>
        this.#nextOfBirthday(birthday, this.#basisOf(familyId, viewer.memberId), now),
      );
    schedule.replace(itemId, reminders);
  }

  /** Removes every reminder of the member's profile birthday, such as when they are removed. */
  removeBirthday(birthdayMemberId: string): void {
    this.#dependencies.schedule.remove(profileBirthdayId(birthdayMemberId));
  }

  /**
   * The member's next reminder of the item, an event or a profile birthday, after the moment; none
   * for an item they no longer see. Asked once their stored one fired.
   */
  nextOf(familyId: string, itemId: string, memberId: string, after: Date): CalendarReminder[] {
    const { events, ownReminders, members } = this.#dependencies;
    const birthdayMemberId = parseProfileBirthdayId(itemId);
    if (birthdayMemberId !== undefined) {
      const birthday = birthdaysOf(members).find((one) => one.memberId === birthdayMemberId);
      if (birthday === undefined || members.find(memberId) === undefined) return [];
      return this.#nextOfBirthday(birthday, this.#basisOf(familyId, memberId), after);
    }
    const series = events.find(familyId, itemId);
    if (series === undefined || !viewersOf(series, members).includes(memberId)) return [];
    const own = ownReminders.find(familyId, itemId, memberId);
    return this.#nextOfEvent(series, this.#basisOf(familyId, memberId), own, after);
  }

  #basisOf(familyId: string, memberId: string): MemberBasis {
    const { settings, timeZones } = this.#dependencies;
    return {
      memberId,
      settings: settings.find(familyId, memberId),
      zone: timeZones.ofMember(memberId),
    };
  }

  #nextOfEvent(
    series: EventSeries,
    basis: MemberBasis,
    own: readonly ReminderChoice[] | undefined,
    after: Date,
  ): CalendarReminder[] {
    const next = nextEventReminder(
      series,
      (occurrence) => effectiveReminders(occurrence, basis.memberId, own, basis.settings).choices,
      basis.zone,
      after,
    );
    if (next === undefined) return [];
    const occurrence = next.of;
    const date = occurrence.allDay
      ? dateOf(occurrence.startLocal)
      : dateOf(localOf(occurrence.start, basis.zone));
    return [
      {
        memberId: basis.memberId,
        moment: next.moment,
        params: {
          kind: "event",
          event: occurrence.title,
          date,
          time: occurrence.allDay ? null : localOf(occurrence.start, basis.zone).slice(11, 16),
          birthday: occurrence.category === "birthday",
          age: occurrence.category === "birthday" ? turnsOn(occurrence.birthYear, date) : null,
        },
        link: eventLink(series, occurrence),
        choices: next.choices,
      },
    ];
  }

  #nextOfBirthday(birthday: BirthdayOf, basis: MemberBasis, after: Date): CalendarReminder[] {
    const choice = basis.settings.birthdays;
    if (choice === null) return [];
    const next = nextBirthdayReminder(birthday.birthday, choice, basis.zone, after);
    if (next === undefined) return [];
    return [
      {
        memberId: basis.memberId,
        moment: next.moment,
        params: {
          kind: "birthday",
          name: birthday.displayName,
          date: next.of,
          age: turnsOn(birthday.birthday.year, next.of),
        },
        link: `/members/${encodeURIComponent(birthday.memberId)}`,
        choices: next.choices,
      },
    ];
  }
}

/** Who sees the event: every member for a shared one, its owner alone for a private one. */
function viewersOf(series: EventSeries, members: Pick<Members, "find" | "list">): string[] {
  const { event } = series;
  if (event.private) return members.find(event.ownerId) === undefined ? [] : [event.ownerId];
  return members.list().map((member) => member.memberId);
}

function birthdaysOf(members: Pick<Members, "list">): BirthdayOf[] {
  return members.list().flatMap((member) =>
    member.birthday === null
      ? []
      : [
          {
            memberId: member.memberId,
            displayName: member.displayName,
            birthday: member.birthday,
          },
        ],
  );
}

/** The occurrence's screen: `?at=` its key on a repeating event. */
function eventLink(series: EventSeries, occurrence: Occurrence): string {
  const path = eventPath(series.event.id);
  return occurrence.key === null ? path : `${path}?at=${encodeURIComponent(occurrence.key)}`;
}
