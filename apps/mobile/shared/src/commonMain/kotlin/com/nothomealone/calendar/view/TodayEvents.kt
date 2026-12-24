package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.data.OutsideCalendar
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone

/*
 * The calendar's part of Today (docs/calendar/spec.md#today-card), as the web's today-card.tsx: today's events in
 * the device's zone, as the month's day list shows them. Birthdays are loaded on their own, so neither a
 * Birthday event nor a profile birthday is among them. Today moves on at midnight.
 */

/** The occurrences Today loads: [today]'s, cut in [zone], every event the member sees. */
fun todayRangeOf(
    today: LocalDate,
    zone: TimeZone,
): OccurrenceRange = OccurrenceRange(from = today, to = today, timeZone = zone.id, takingPart = false)

/**
 * [today]'s events on the wall clock of [zone], outside calendars' too, all-day first then by start, without birthdays. A list kept from
 * yesterday while today's loads keeps only what falls on today.
 */
fun todayEventsOf(
    items: List<CalendarItem>,
    today: LocalDate,
    zone: TimeZone,
    colours: MemberColours,
    outsideCalendars: List<OutsideCalendar> = emptyList(),
): List<ViewEvent> = eventsOn(viewEventsOf(items, zone, colours, outsideCalendars).filterNot { it.birthday }, today)
