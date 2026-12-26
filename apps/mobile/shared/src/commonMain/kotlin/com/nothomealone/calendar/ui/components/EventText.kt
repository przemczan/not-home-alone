package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.eventLocalTimeOf
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_categories_anniversary
import com.nothomealone.resources.calendar_categories_appointment
import com.nothomealone.resources.calendar_categories_bill
import com.nothomealone.resources.calendar_categories_birthday
import com.nothomealone.resources.calendar_categories_event
import com.nothomealone.resources.calendar_categories_holiday
import com.nothomealone.resources.calendar_categories_meeting
import com.nothomealone.resources.calendar_categories_other
import com.nothomealone.resources.calendar_categories_sport
import com.nothomealone.resources.calendar_event_all_day_dates
import com.nothomealone.resources.common_just_say_it_all_day
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.today.monthName
import com.nothomealone.today.weekdayName
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A category's name, as the web's `categories` words it. */
fun categoryName(category: EventCategory): StringResource =
    when (category) {
        EventCategory.Event -> Res.string.calendar_categories_event
        EventCategory.Birthday -> Res.string.calendar_categories_birthday
        EventCategory.Anniversary -> Res.string.calendar_categories_anniversary
        EventCategory.Appointment -> Res.string.calendar_categories_appointment
        EventCategory.Sport -> Res.string.calendar_categories_sport
        EventCategory.Meeting -> Res.string.calendar_categories_meeting
        EventCategory.Bill -> Res.string.calendar_categories_bill
        EventCategory.Holiday -> Res.string.calendar_categories_holiday
        EventCategory.Other -> Res.string.calendar_categories_other
    }

/**
 * When [event] is, on one line, as the web's When text: an all-day one's dates alone, a timed one's
 * "Tuesday 15 December, 16:30–17:30", or "Tuesday 15 December, 22:00 – Wednesday 16 December, 06:00" when it
 * ends on another day. A day of another year than [thisYear] has its year.
 */
@Composable
fun eventWhenLine(
    event: CalendarEvent,
    shownZone: TimeZone,
    thisYear: Int,
): String {
    val startsAt = event.startsAt
    val endsAt = event.endsAt
    if (event.allDay || startsAt == null || endsAt == null) return allDayDates(event, thisYear)
    return timedLine(wallClockIn(startsAt, shownZone), wallClockIn(endsAt, shownZone), thisYear)
}

/** When [event] is, on one line that says an all-day one is: "Tuesday 15 December, all day" ([eventWhenLine]). */
@Composable
fun eventWhenStatus(
    event: CalendarEvent,
    shownZone: TimeZone,
    thisYear: Int,
): String {
    val line = eventWhenLine(event, shownZone, thisYear)
    return if (event.allDay) stringResource(Res.string.calendar_event_all_day_dates, line) else line
}

/** When [event] is, as [eventWhenStatus] words it, on the wall clock the view drew it on. */
@Composable
fun viewEventWhenStatus(
    event: ViewEvent,
    thisYear: Int,
): String {
    if (!event.allDay) return timedLine(event.start, event.end, thisYear)
    return stringResource(Res.string.calendar_event_all_day_dates, datesLine(event.start.date, event.days().last(), thisYear))
}

/** When the event of [draft] is, as [eventWhenStatus] words it, on the wall clock of the draft's own zone. */
@Composable
fun draftWhenStatus(
    draft: EventDraft,
    thisYear: Int,
): String {
    if (!draft.allDay) return timedLine(draft.start, draft.end, thisYear)
    return stringResource(Res.string.common_just_say_it_all_day, datesLine(draft.startDate, draft.endDate, thisYear))
}

/** The day [event] starts on: an all-day one's the same everywhere, a timed one's on the wall clock of [shownZone]. */
fun eventStartDay(
    event: CalendarEvent,
    shownZone: TimeZone,
): LocalDate {
    val startsAt = event.startsAt
    return if (event.allDay || startsAt == null) eventLocalTimeOf(event.start).date else wallClockIn(startsAt, shownZone).date
}

/** An all-day event's dates, the same everywhere: "Tuesday 15 December", or the first and last day. */
@Composable
private fun allDayDates(
    event: CalendarEvent,
    thisYear: Int,
): String = datesLine(eventLocalTimeOf(event.start).date, eventLocalTimeOf(event.end).date, thisYear)

@Composable
private fun datesLine(
    first: LocalDate,
    last: LocalDate,
    thisYear: Int,
): String = if (first == last) longDate(first, thisYear) else "${longDate(first, thisYear)} – ${longDate(last, thisYear)}"

/** A timed event's day and times; one that ends as it starts, as outside calendars have, has the one time. */
@Composable
private fun timedLine(
    start: LocalDateTime,
    end: LocalDateTime,
    thisYear: Int,
): String =
    when {
        start == end -> moment(start, thisYear)
        start.date == end.date -> "${moment(start, thisYear)}–${clockText(end.time)}"
        else -> "${moment(start, thisYear)} – ${moment(end, thisYear)}"
    }

/** [date] as "Tuesday 15 December", the Today screen's way, with its year when that isn't [thisYear]. */
@Composable
private fun longDate(
    date: LocalDate,
    thisYear: Int,
): String {
    val month = stringResource(monthName(date.month))
    return stringResource(
        Res.string.mobile_today_date,
        stringResource(weekdayName(date.dayOfWeek)),
        date.day.toString(),
        if (date.year == thisYear) month else "$month ${date.year}",
    )
}

@Composable
private fun moment(
    clock: LocalDateTime,
    thisYear: Int,
): String = "${longDate(clock.date, thisYear)}, ${clockText(clock.time)}"
