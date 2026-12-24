package com.nothomealone.calendar.data

import kotlin.time.Instant

/** Anna's (`m1`) School calendar, shared and updated on 2026-12-21 at 11:12 in Warsaw, unless a test changes it. */
fun outsideCalendar(
    id: String = "school",
    name: String = "School",
    colour: String = "teal",
    private: Boolean = false,
    hidden: Boolean = false,
    owner: OutsideCalendarOwner = OutsideCalendarOwner("m1", "Anna Nowak", removed = false),
    lastUpdatedAt: Instant? = Instant.parse("2026-12-21T10:12:00Z"),
    error: OutsideCalendarError? = null,
    skippedEvents: Int = 0,
    refreshing: Boolean = false,
): OutsideCalendar = OutsideCalendar(id, name, colour, private, hidden, owner, lastUpdatedAt, error, skippedEvents, refreshing)

/** School's Parents' evening on 2026-12-21 from 17:00 to 18:00 in Warsaw. */
fun outsideEvent(
    id: String = "o1",
    calendarId: String = "school",
    title: String = "Parents' evening",
    place: String = "Hall",
    description: String = "Room 12",
    allDay: Boolean = false,
    start: String = "2026-12-21T17:00",
    end: String = "2026-12-21T18:00",
    startsAt: Instant? = if (allDay) null else Instant.parse("2026-12-21T16:00:00Z"),
    endsAt: Instant? = if (allDay) null else Instant.parse("2026-12-21T17:00:00Z"),
): CalendarItem.OutsideEvent = CalendarItem.OutsideEvent(id, calendarId, title, place, description, allDay, start, end, startsAt, endsAt)
