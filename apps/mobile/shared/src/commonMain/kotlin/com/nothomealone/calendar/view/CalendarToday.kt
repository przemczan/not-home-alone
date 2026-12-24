package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.UpcomingBirthday
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime

/*
 * What the calendar shows on Today at one moment (docs/mobile-app/ui-guidelines.md): the next event on its card, what
 * lasts all day, and the events after the next one. An event that is over isn't there.
 */

/** The calendar's part of Today. */
data class CalendarToday(
    val date: LocalDate,
    /** The timed event on now, or else the next one today. */
    val next: NextEvent?,
    /** Today's birthdays, then its all-day events. */
    val allDay: List<AllDayItem>,
    /** Today's timed events after [next], by start. */
    val later: List<ViewEvent>,
) {
    /** Whether there is anything to show in rows, under the card. */
    val hasRows: Boolean get() = allDay.isNotEmpty() || later.isNotEmpty()

    val isEmpty: Boolean get() = next == null && !hasRows
}

/** The event on Today's card and how soon it starts. */
data class NextEvent(
    val event: ViewEvent,
    val startsIn: StartsIn,
)

/** How soon an event starts, as Today's card says it. */
sealed interface StartsIn {
    /** It has begun. */
    data object Now : StartsIn

    /** In under an hour. */
    data class Minutes(
        val minutes: Int,
    ) : StartsIn

    /** In an hour or more, rounded to the nearest. */
    data class Hours(
        val hours: Int,
    ) : StartsIn
}

/** What lasts all of today. */
sealed interface AllDayItem {
    data class Birthday(
        val birthday: UpcomingBirthday,
    ) : AllDayItem

    data class Event(
        val event: ViewEvent,
    ) : AllDayItem
}

/** What Today shows at [now] of today's [events], as [todayEventsOf] gives them, and of the [birthdays] ahead. */
fun calendarTodayOf(
    events: List<ViewEvent>,
    birthdays: List<UpcomingBirthday>,
    now: LocalDateTime,
): CalendarToday {
    val (allDay, timed) = events.partition(ViewEvent::allDay)
    val notOver = timed.filter { it.end > now }
    return CalendarToday(
        date = now.date,
        next = notOver.firstOrNull()?.let { NextEvent(it, startsIn(it.start, now)) },
        allDay = birthdays.filter { it.date == now.date }.map(AllDayItem::Birthday) + allDay.map(AllDayItem::Event),
        later = notOver.drop(1),
    )
}

/** The nearest of [birthdays], given by date, after [today], whose own Today shows in full. */
fun nextBirthdayAfter(
    today: LocalDate,
    birthdays: List<UpcomingBirthday>,
): UpcomingBirthday? = birthdays.firstOrNull { it.date > today }

private const val MINUTES_IN_HOUR = 60

private fun startsIn(
    start: LocalDateTime,
    now: LocalDateTime,
): StartsIn {
    if (start <= now) return StartsIn.Now
    // From the minute the phone's clock shows, so an event half a minute away isn't "in 0 minutes".
    val shownNow = LocalDateTime(now.date, LocalTime(now.hour, now.minute))
    val minutes = wallMinutesBetween(shownNow, start).toInt()
    return if (minutes < MINUTES_IN_HOUR) StartsIn.Minutes(minutes) else StartsIn.Hours((minutes + MINUTES_IN_HOUR / 2) / MINUTES_IN_HOUR)
}
