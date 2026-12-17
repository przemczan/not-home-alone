package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.DAY_REMINDER_DAYS_CHOICES
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.data.TIMED_REMINDER_MINUTES_CHOICES
import kotlinx.datetime.LocalTime

/*
 * The reminders a member may choose and their words, as the web's reminder-texts.ts has them. The words are
 * a [ReminderAmount], which ReminderText.kt puts in the member's language.
 */

/** How far before a reminder fires: at start or on the day, or so many minutes, hours, days or weeks before. */
sealed interface ReminderAmount {
    /** A timed event's start. */
    data object AtStart : ReminderAmount

    /** An all-day event's or a birthday's own day. */
    data object OnTheDay : ReminderAmount

    data class Minutes(
        val count: Int,
    ) : ReminderAmount

    data class Hours(
        val count: Int,
    ) : ReminderAmount

    data class Days(
        val count: Int,
    ) : ReminderAmount

    data class Weeks(
        val count: Int,
    ) : ReminderAmount
}

/** [minutes] before a timed event's start in the largest whole unit: 1440 is 1 day, 10080 is 1 week. */
fun minutesAmount(minutes: Int): ReminderAmount =
    when {
        minutes == 0 -> ReminderAmount.AtStart
        minutes % MINUTES_PER_WEEK == 0 -> ReminderAmount.Weeks(minutes / MINUTES_PER_WEEK)
        minutes % MINUTES_PER_DAY == 0 -> ReminderAmount.Days(minutes / MINUTES_PER_DAY)
        minutes % MINUTES_PER_HOUR == 0 -> ReminderAmount.Hours(minutes / MINUTES_PER_HOUR)
        else -> ReminderAmount.Minutes(minutes)
    }

/** [days] before an all-day event or a birthday: 0 is on the day, 7 is 1 week. */
fun daysAmount(days: Int): ReminderAmount =
    when {
        days == 0 -> ReminderAmount.OnTheDay
        days % DAYS_PER_WEEK == 0 -> ReminderAmount.Weeks(days / DAYS_PER_WEEK)
        else -> ReminderAmount.Days(days)
    }

/**
 * The reminders an occurrence of [kind] offers: a timed one's minutes before its start; an all-day one's days
 * before it, each at [dayTime], which the member changes on the reminder.
 */
fun reminderChoicesFor(
    kind: ReminderKind,
    dayTime: LocalTime = DEFAULT_DAY_REMINDER_TIME,
): List<ReminderChoice> =
    when (kind) {
        ReminderKind.Timed -> TIMED_REMINDER_MINUTES_CHOICES.map(ReminderChoice::Timed)
        ReminderKind.AllDay -> DAY_REMINDER_DAYS_CHOICES.map { ReminderChoice.Day(it, dayTime) }
    }

/** Whether [choice] is one a reminder of [kind] may be. */
fun ReminderKind.offers(choice: ReminderChoice): Boolean =
    when (choice) {
        is ReminderChoice.Timed -> this == ReminderKind.Timed && choice.minutesBefore in TIMED_REMINDER_MINUTES_CHOICES
        is ReminderChoice.Day -> this == ReminderKind.AllDay && choice.daysBefore in DAY_REMINDER_DAYS_CHOICES
    }

/** The time a new all-day reminder starts at: the server's default for all-day events, the day before at 18:00. */
val DEFAULT_DAY_REMINDER_TIME: LocalTime = LocalTime(18, 0)

/** The time a birthday reminder starts at: the server's default for birthdays, on the day at 08:00. */
val DEFAULT_BIRTHDAY_REMINDER_TIME: LocalTime = LocalTime(8, 0)

/**
 * Whether [choice] fills the same place among [reminderChoicesFor]'s as [other]: the same minutes before, or the
 * same day before at any time, so each choice is offered once.
 */
fun ReminderChoice.sameChoiceAs(other: ReminderChoice): Boolean =
    when (this) {
        is ReminderChoice.Timed -> this == other
        is ReminderChoice.Day -> other is ReminderChoice.Day && daysBefore == other.daysBefore
    }

/**
 * [this] with [choice] added at the end, or taken out, each at most [OWN_REMINDERS_MAX]: a day one added takes
 * the time of the last day one chosen, so a member who changed it changes it once.
 */
fun List<ReminderChoice>.withReminder(
    choice: ReminderChoice,
    chosen: Boolean,
): List<ReminderChoice> {
    val others = filterNot { it.sameChoiceAs(choice) }
    if (!chosen) return others
    if (others.size >= OWN_REMINDERS_MAX) return this
    val added =
        when (choice) {
            is ReminderChoice.Timed -> choice
            is ReminderChoice.Day -> choice.copy(time = others.filterIsInstance<ReminderChoice.Day>().lastOrNull()?.time ?: choice.time)
        }
    return others + added
}

/**
 * The reminders the editor opens with, as the web's my-reminders.tsx: the member's own, else the ones the
 * occurrence gives them, of its kind, at most [OWN_REMINDERS_MAX]; with none, the server's default for its kind.
 */
fun startingReminderChoices(reminders: MyEventReminders): List<ReminderChoice> {
    val shown = (reminders.own ?: reminders.effective).filter { reminders.kind.offers(it) }.take(OWN_REMINDERS_MAX)
    if (shown.isNotEmpty()) return shown
    return when (reminders.kind) {
        ReminderKind.Timed -> listOf(ReminderChoice.Timed(DEFAULT_TIMED_REMINDER_MINUTES))
        ReminderKind.AllDay -> listOf(ReminderChoice.Day(DEFAULT_DAY_REMINDER_DAYS, DEFAULT_DAY_REMINDER_TIME))
    }
}

/**
 * The reminders the member's [settings] give them on a new event (calendar 0011, who is reminded): the birthday
 * default on a [birthday], else the default of its kind when they are [takingPart], else none.
 */
fun defaultRemindersFor(
    settings: CalendarReminderSettings,
    kind: ReminderKind,
    birthday: Boolean,
    takingPart: Boolean,
): List<ReminderChoice> =
    when {
        birthday -> listOfNotNull(settings.birthdays)
        !takingPart -> emptyList()
        kind == ReminderKind.Timed -> listOfNotNull(settings.timed)
        else -> listOfNotNull(settings.allDay)
    }

private const val DEFAULT_TIMED_REMINDER_MINUTES = 60
private const val DEFAULT_DAY_REMINDER_DAYS = 1

private const val MINUTES_PER_HOUR = 60
private const val MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR
private const val DAYS_PER_WEEK = 7
private const val MINUTES_PER_WEEK = DAYS_PER_WEEK * MINUTES_PER_DAY
