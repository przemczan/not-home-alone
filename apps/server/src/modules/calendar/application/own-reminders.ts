import { effectiveReminders, type EffectiveReminders } from "../domain/effective-reminders.ts";
import { maySetOwnReminders } from "../domain/event-permissions.ts";
import { ownChoices, type ReminderChoice } from "../domain/reminder-choices.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { OwnRemindersRepository } from "../ports/own-reminders-repository.ts";
import type { ReminderSettingsRepository } from "../ports/reminder-settings-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { CalendarReminders } from "./calendar-reminders.ts";
import { occurrenceToShow } from "./shown-event.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";

/** A member's reminders on an event, at one occurrence. */
export interface OwnRemindersView {
  /** Their own on the series; empty when off, undefined while they use their defaults. */
  readonly own: readonly ReminderChoice[] | undefined;
  /** The occurrence's kind, which the choices it offers depend on. */
  readonly allDay: boolean;
  /** What the occurrence gives them. */
  readonly effective: EffectiveReminders;
}

export interface OwnRemindersDependencies {
  readonly events: EventRepository;
  readonly ownReminders: OwnRemindersRepository;
  readonly settings: ReminderSettingsRepository;
  readonly reminders: CalendarReminders;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
}

/**
 * The caller's own reminders on an event they see, kept for every occurrence of its series
 * (docs/calendar/decisions/0011-reminders-as-built.md). Each change writes the caller's row alone,
 * never another member's, and re-times their reminder of the event in the same transaction.
 * Throws `CalendarEventNotFound` for an event the caller doesn't see, `OccurrenceNotFound` for a
 * key off its schedule, `CalendarActionNotAllowed` without view, and `InvalidReminderChoice` for
 * choices the rules refuse.
 */
export class OwnReminders {
  readonly #dependencies: OwnRemindersDependencies;

  constructor(dependencies: OwnRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  get(actor: Actor, eventId: string, key?: string): OwnRemindersView {
    return this.#viewAt(actor, eventId, key);
  }

  /** Sets the caller's own reminders: up to 3, or none to turn them off. */
  set(
    actor: Actor,
    eventId: string,
    choices: readonly ReminderChoice[],
    key?: string,
  ): OwnRemindersView {
    const checked = ownChoices(choices);
    return this.#change(actor, eventId, key, () => {
      const { ownReminders, clock } = this.#dependencies;
      ownReminders.set(actor.familyId, eventId, actor.memberId, checked, clock.now());
    });
  }

  /** Takes the caller back to their defaults on the event. */
  reset(actor: Actor, eventId: string, key?: string): OwnRemindersView {
    return this.#change(actor, eventId, key, () => {
      this.#dependencies.ownReminders.delete(actor.familyId, eventId, actor.memberId);
    });
  }

  #change(
    actor: Actor,
    eventId: string,
    key: string | undefined,
    write: () => void,
  ): OwnRemindersView {
    const { events, reminders, transactions } = this.#dependencies;
    return transactions.run(() => {
      const series = visibleEvent(events, actor, eventId);
      requireAllowed(maySetOwnReminders(actor, series.event), "set reminders on");
      write();
      reminders.syncEventFor(actor.familyId, eventId, actor.memberId);
      return this.#viewAt(actor, eventId, key);
    });
  }

  #viewAt(actor: Actor, eventId: string, key: string | undefined): OwnRemindersView {
    const { events, ownReminders, settings } = this.#dependencies;
    const series = visibleEvent(events, actor, eventId);
    requireAllowed(maySetOwnReminders(actor, series.event), "see reminders on");
    const occurrence = occurrenceToShow(series, key);
    const own = ownReminders.find(actor.familyId, eventId, actor.memberId);
    return {
      own,
      allDay: occurrence.allDay,
      effective: effectiveReminders(
        occurrence,
        actor.memberId,
        own,
        settings.find(actor.familyId, actor.memberId),
      ),
    };
  }
}
