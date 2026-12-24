package com.nothomealone.calendar.data

import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.newEventOf
import com.nothomealone.calendar.view.problems
import com.nothomealone.calendar.view.startOf
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * Makes [title], as typed in a dock's field, an event all of [day], else as the form starts one at [now] in [zone]. It
 * throws when the save fails, and for a title the form wouldn't take.
 */
internal suspend fun CalendarRepository.createEventOn(
    day: LocalDate,
    title: String,
    now: Instant,
    zone: TimeZone,
): CalendarEvent {
    val draft = newEventDraft(now, zone.id, picked = NewEventStart(startOf(day))).copy(title = title.trim(), allDay = true)
    require(draft.problems().isEmpty() && draft.title.length <= EVENT_TITLE_MAX_LENGTH) { "The form doesn't take this title" }
    return createEvent(newEventOf(draft))
}
