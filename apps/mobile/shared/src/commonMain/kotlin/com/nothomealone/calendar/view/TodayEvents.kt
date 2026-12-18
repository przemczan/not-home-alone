package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.OccurrenceRange
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone

/*
 * The calendar's card on Today (docs/modules/spec.md#today-cards), as the web's today-card.tsx: today's events in
 * the device's zone, as the month's day list shows them. Birthdays have their own list on the card, so neither a
 * Birthday event nor a profile birthday is among them. Today moves on at midnight.
 */

/** The occurrences the card loads: [today]'s, cut in [zone], every event the member sees. */
fun todayRangeOf(
    today: LocalDate,
    zone: TimeZone,
): OccurrenceRange = OccurrenceRange(from = today, to = today, timeZone = zone.id, takingPart = false)

/**
 * [today]'s events on the wall clock of [zone], all-day first then by start, without birthdays. A list kept from
 * yesterday while today's loads keeps only what falls on today.
 */
fun todayEventsOf(
    items: List<CalendarItem>,
    today: LocalDate,
    zone: TimeZone,
    colours: MemberColours,
): List<ViewEvent> {
    val events = items.filterIsInstance<CalendarItem.Occurrence>().filter { it.category != EventCategory.Birthday }
    return eventsOn(viewEventsOf(events, zone, colours), today)
}
