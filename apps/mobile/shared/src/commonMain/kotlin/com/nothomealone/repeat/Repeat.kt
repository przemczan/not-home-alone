package com.nothomealone.repeat

import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate

/**
 * How a task or an event repeats (packages/contracts/src/repeat.ts): every [interval] days, weeks on chosen
 * weekdays, months on a day of the month, or years, until its [ends]. Tasks and the calendar share this one
 * shape; each module maps its own generated API model to and from it.
 */
sealed interface Repeat {
    /** Every how many days, weeks, months or years, 1 to [REPEAT_INTERVAL_MAX]. */
    val interval: Int
    val ends: RepeatEnd

    data class Daily(
        override val interval: Int,
        override val ends: RepeatEnd,
    ) : Repeat

    /** Every [interval] weeks on [weekdays], at least one; weeks start on Monday. */
    data class Weekly(
        override val interval: Int,
        val weekdays: Set<DayOfWeek>,
        override val ends: RepeatEnd,
    ) : Repeat

    /** Every [interval] months on [dayOfMonth], 1 to 31; past the month's end, its last day. */
    data class Monthly(
        override val interval: Int,
        val dayOfMonth: Int,
        override val ends: RepeatEnd,
    ) : Repeat

    /** Every [interval] years on the first occurrence's day. */
    data class Yearly(
        override val interval: Int,
        override val ends: RepeatEnd,
    ) : Repeat
}

/** How a series ends. */
sealed interface RepeatEnd {
    data object Never : RepeatEnd

    /** Nothing starts after [date]. */
    data class On(
        val date: LocalDate,
    ) : RepeatEnd

    /** After [times] occurrences, the first included, 1 to [REPEAT_TIMES_MAX]. */
    data class After(
        val times: Int,
    ) : RepeatEnd
}

/** docs/tasks/decisions/0010-recurring-as-built.md: the limits of a repeat rule and its end. */
const val REPEAT_INTERVAL_MAX = 99
const val REPEAT_TIMES_MAX = 999

/**
 * Keeps a repeat on its first date when that moves, as an event's must be (the iCal feed needs it): a weekly
 * repeat swaps the old date's weekday for the new one's, a monthly one takes the new day.
 */
fun Repeat.withFirstDate(
    before: LocalDate,
    after: LocalDate,
): Repeat =
    when {
        after == before -> this
        this is Repeat.Weekly -> copy(weekdays = weekdays - before.dayOfWeek + after.dayOfWeek)
        this is Repeat.Monthly -> copy(dayOfMonth = after.day)
        else -> this
    }
