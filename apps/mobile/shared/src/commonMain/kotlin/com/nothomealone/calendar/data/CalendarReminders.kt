package com.nothomealone.calendar.data

import kotlinx.datetime.LocalTime

/*
 * Calendar reminders (packages/contracts/src/calendar/reminders.ts, calendar decision 0011): each member's
 * defaults, and their own reminders on an event, which apply to every repeat of it. Reminders come as the
 * server's push, so nothing is scheduled on the phone.
 */

/** One reminder: minutes before a timed event, or a day and time for an all-day event or a birthday. */
sealed interface ReminderChoice {
    /** A timed event's reminder, real minutes before its start: one of [TIMED_REMINDER_MINUTES_CHOICES]. */
    data class Timed(
        val minutesBefore: Int,
    ) : ReminderChoice

    /**
     * An all-day event's or a birthday's reminder, [daysBefore] the day (one of [DAY_REMINDER_DAYS_CHOICES]) at
     * [time] on the member's own wall clock, wherever they are.
     */
    data class Day(
        val daysBefore: Int,
        val time: LocalTime,
    ) : ReminderChoice
}

/** The minutes before a timed event's start a reminder may fire: at start up to 1 week before. */
val TIMED_REMINDER_MINUTES_CHOICES: List<Int> = listOf(0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080)

/** The days before an all-day event or a birthday a reminder may fire: on the day up to 1 week before. */
val DAY_REMINDER_DAYS_CHOICES: List<Int> = listOf(0, 1, 2, 7)

/** The most reminders a member may set on one event. */
const val OWN_REMINDERS_MAX = 3

/** Whether an occurrence is timed or all day, which reminders it offers. */
enum class ReminderKind { Timed, AllDay }

/** Where the reminders a member gets on an occurrence come from. */
enum class ReminderSource {
    /** Their own, set on the event. */
    Own,

    /** Their default for events they take part in. */
    Default,

    /** Their birthday default. */
    Birthday,

    /** None at all. */
    None,
}

/** The member's reminders on an event, at the occurrence shown (design 10.6). */
data class MyEventReminders(
    /** Their own reminders on the event; empty when turned off, null when they use their default. */
    val own: List<ReminderChoice>?,
    val kind: ReminderKind,
    /** Where the reminders they get come from. */
    val source: ReminderSource,
    /** The reminders the occurrence gives them. */
    val effective: List<ReminderChoice>,
)

/** The member's default calendar reminders (design 5.2); each null for none. */
data class CalendarReminderSettings(
    /** For timed events they take part in. */
    val timed: ReminderChoice.Timed?,
    /** For all-day events they take part in. */
    val allDay: ReminderChoice.Day?,
    /** For every birthday they see. */
    val birthdays: ReminderChoice.Day?,
)
