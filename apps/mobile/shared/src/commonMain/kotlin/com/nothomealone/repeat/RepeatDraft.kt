package com.nothomealone.repeat

import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate

/** What a repeat counts in. */
enum class RepeatUnit { Day, Week, Month, Year }

/** How a repeat's series ends, as [RepeatEnd]'s kinds. */
enum class RepeatEndKind { Never, On, After }

/**
 * A task's or an event's repeat as a form holds it (the web's repeat-draft.ts): numbers as typed, and the
 * details of every unit, so switching units back and forth keeps what was chosen.
 */
data class RepeatDraft(
    /** The unit, or null for one that doesn't repeat. */
    val unit: RepeatUnit?,
    val interval: String,
    val weekdays: Set<DayOfWeek>,
    val dayOfMonth: String,
    val ends: RepeatEndKind,
    /** The last day, or null while none is chosen. */
    val endDate: LocalDate?,
    val times: String,
)

val noRepeat: RepeatDraft =
    RepeatDraft(
        unit = null,
        interval = "1",
        weekdays = emptySet(),
        dayOfMonth = "1",
        ends = RepeatEndKind.Never,
        endDate = null,
        times = "10",
    )

fun repeatDraftOf(repeat: Repeat?): RepeatDraft {
    if (repeat == null) return noRepeat
    val ends = repeat.ends
    return RepeatDraft(
        unit = unitOf(repeat),
        interval = repeat.interval.toString(),
        weekdays = (repeat as? Repeat.Weekly)?.weekdays.orEmpty(),
        dayOfMonth = (repeat as? Repeat.Monthly)?.dayOfMonth?.toString() ?: noRepeat.dayOfMonth,
        ends =
            when (ends) {
                RepeatEnd.Never -> RepeatEndKind.Never
                is RepeatEnd.On -> RepeatEndKind.On
                is RepeatEnd.After -> RepeatEndKind.After
            },
        endDate = (ends as? RepeatEnd.On)?.date,
        times = (ends as? RepeatEnd.After)?.times?.toString() ?: noRepeat.times,
    )
}

private fun unitOf(repeat: Repeat): RepeatUnit =
    when (repeat) {
        is Repeat.Daily -> RepeatUnit.Day
        is Repeat.Weekly -> RepeatUnit.Week
        is Repeat.Monthly -> RepeatUnit.Month
        is Repeat.Yearly -> RepeatUnit.Year
    }

/**
 * Switches the unit. Weeks start on [firstDate]'s weekday (a task's due date, an event's start) and months
 * on its day, where the first copy or occurrence falls; "doesn't repeat" (null) forgets the rest.
 */
fun RepeatDraft.withUnit(
    unit: RepeatUnit?,
    firstDate: LocalDate,
): RepeatDraft =
    when (unit) {
        null -> noRepeat
        RepeatUnit.Week -> copy(unit = unit, weekdays = setOf(firstDate.dayOfWeek))
        RepeatUnit.Month -> copy(unit = unit, dayOfMonth = firstDate.day.toString())
        else -> copy(unit = unit)
    }

/**
 * Keeps a repeat on its first date when that moves, as an event's must be (the iCal feed needs it): a weekly
 * repeat swaps the old date's weekday for the new one's, a monthly one takes the new day. A date not yet
 * chosen ([after] null) changes nothing.
 */
fun RepeatDraft.withFirstDate(
    before: LocalDate?,
    after: LocalDate?,
): RepeatDraft {
    if (after == null || after == before) return this
    return when (unit) {
        RepeatUnit.Week -> {
            val kept = if (before == null) weekdays else weekdays - before.dayOfWeek
            copy(weekdays = kept + after.dayOfWeek)
        }

        RepeatUnit.Month -> {
            copy(dayOfMonth = after.day.toString())
        }

        else -> {
            this
        }
    }
}

/** Chooses [weekday] or leaves it out; the last one stays, as a weekly repeat needs one, and so does [kept]. */
fun RepeatDraft.toggleWeekday(
    weekday: DayOfWeek,
    kept: DayOfWeek? = null,
): RepeatDraft {
    if (weekday !in weekdays) return copy(weekdays = weekdays + weekday)
    if (weekdays.size == 1 || weekday == kept) return this
    return copy(weekdays = weekdays - weekday)
}

/** The repeat as it is saved, or null for none; typed numbers are kept within their bounds. */
fun RepeatDraft.toRepeat(): Repeat? {
    val interval = whole(interval, REPEAT_INTERVAL_MAX)
    val ends = endOf(this)
    return when (unit) {
        null -> null
        RepeatUnit.Day -> Repeat.Daily(interval, ends)
        RepeatUnit.Week -> Repeat.Weekly(interval, weekdays, ends)
        RepeatUnit.Month -> Repeat.Monthly(interval, whole(dayOfMonth, DAY_OF_MONTH_MAX), ends)
        RepeatUnit.Year -> Repeat.Yearly(interval, ends)
    }
}

private fun endOf(draft: RepeatDraft): RepeatEnd =
    when (draft.ends) {
        RepeatEndKind.Never -> RepeatEnd.Never

        // A form always chooses a last day with "On a date", so without one it never ends.
        RepeatEndKind.On -> draft.endDate?.let { RepeatEnd.On(it) } ?: RepeatEnd.Never

        RepeatEndKind.After -> RepeatEnd.After(whole(draft.times, REPEAT_TIMES_MAX))
    }

/** A typed number as a whole number from 1 to [max]: "2.5" is 2, and what isn't a number is 1. */
internal fun whole(
    text: String,
    max: Int,
): Int = (text.trim().toDoubleOrNull()?.toInt() ?: 1).coerceIn(1, max)

/** The last day a month can have, the most a monthly repeat's day can be. */
const val DAY_OF_MONTH_MAX = 31
