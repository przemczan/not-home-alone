package com.nothomealone.calendar

import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventFormException
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.NewCalendarEvent
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.repeat.Repeat
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.time.Instant

/**
 * A [CalendarRepository] the calendar's tests drive: its items, event and participants are set directly in
 * their states, whatever range or event is asked for; every write is recorded ([created], [changes],
 * [deletes], [shares]) and every refresh in [refreshes]. [failNextSave] refuses the next create or change with
 * a form error, and [failure] makes every write throw instead.
 */
class FakeCalendarRepository(
    items: List<CalendarItem> = emptyList(),
    event: CalendarEvent = FakeCalendarRepository.event(),
    participants: List<CalendarParticipant> = FakeCalendarRepository.participants,
) : CalendarRepository {
    val itemsState = MutableStateFlow<LoadState<List<CalendarItem>>>(LoadState.Content(items, LOADED_AT))
    val eventState = MutableStateFlow<LoadState<CalendarEvent>>(LoadState.Content(event, LOADED_AT))
    val participantsState = MutableStateFlow<LoadState<List<CalendarParticipant>>>(LoadState.Content(participants, LOADED_AT))

    /** The ranges the occurrences were asked for, in order. */
    val ranges = mutableListOf<OccurrenceRange>()
    val refreshes = mutableListOf<String>()
    val created = mutableListOf<NewCalendarEvent>()
    val changes = mutableListOf<Change>()
    val deletes = mutableListOf<Delete>()
    val shares = mutableListOf<String>()
    var failure: Exception? = null
    private var formError: EventFormError? = null

    data class Change(
        val eventId: String,
        val changes: CalendarEventChanges,
        val scope: EventScope?,
        val occurrence: String?,
    )

    data class Delete(
        val eventId: String,
        val scope: EventScope?,
        val occurrence: String?,
    )

    /** Refuses the next create or change with [error], as the server refuses a form; the one after saves. */
    fun failNextSave(error: EventFormError) {
        formError = error
    }

    override fun occurrences(range: OccurrenceRange): Flow<LoadState<List<CalendarItem>>> {
        ranges += range
        return itemsState
    }

    override fun event(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<CalendarEvent>> = eventState

    override val participants: Flow<LoadState<List<CalendarParticipant>>> = participantsState

    override suspend fun refreshOccurrences(range: OccurrenceRange) {
        refreshes += "occurrences ${range.from} ${range.to}"
    }

    override suspend fun refreshEvent(
        eventId: String,
        occurrence: String?,
    ) {
        refreshes += "event $eventId $occurrence"
    }

    override suspend fun createEvent(event: NewCalendarEvent): CalendarEvent {
        save()
        created += event
        return FakeCalendarRepository.event(
            id = "new-event",
            title = event.title,
            allDay = event.allDay,
            start = event.start,
            end = event.end,
            timeZone = event.timeZone,
            category = event.category,
            private = event.private,
        )
    }

    override suspend fun changeEvent(
        eventId: String,
        changes: CalendarEventChanges,
        scope: EventScope?,
        occurrence: String?,
    ): CalendarEvent {
        save()
        this.changes += Change(eventId, changes, scope, occurrence)
        return event(id = eventId, occurrence = occurrence, title = changes.title ?: "Swimming")
    }

    override suspend fun deleteEvent(
        eventId: String,
        scope: EventScope?,
        occurrence: String?,
    ) {
        failure?.let { throw it }
        deletes += Delete(eventId, scope, occurrence)
    }

    override suspend fun shareEvent(eventId: String): CalendarEvent {
        failure?.let { throw it }
        shares += eventId
        return event(id = eventId, private = false)
    }

    private fun save() {
        failure?.let { throw it }
        formError?.let { error ->
            formError = null
            throw EventFormException(error)
        }
    }

    companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-21T11:59:00Z")

        val participants: List<CalendarParticipant> =
            listOf(CalendarParticipant("m1", "Anna Nowak"), CalendarParticipant("m2", "Ola Nowak"))

        /**
         * A timed event of Anna's, by default one that doesn't repeat, on 2026-12-21 18:00 to 19:00 in Warsaw;
         * give its moments too when moving a timed one.
         */
        fun event(
            id: String = "e1",
            occurrence: String? = null,
            title: String = "Swimming",
            allDay: Boolean = false,
            start: String = "2026-12-21T18:00",
            end: String = "2026-12-21T19:00",
            timeZone: String? = "Europe/Warsaw",
            category: EventCategory = EventCategory.Sport,
            private: Boolean = false,
            description: String = "",
            place: String = "",
            participants: List<EventParticipant> = emptyList(),
            repeat: Repeat? = null,
            birthYear: Int? = null,
            startsAt: Instant? = if (allDay) null else Instant.parse("2026-12-21T17:00:00Z"),
            endsAt: Instant? = if (allDay) null else Instant.parse("2026-12-21T18:00:00Z"),
        ): CalendarEvent =
            CalendarEvent(
                id = id,
                occurrence = occurrence,
                title = title,
                description = description,
                place = place,
                category = category,
                private = private,
                ownerId = "m1",
                participants = participants,
                allDay = allDay,
                start = start,
                end = end,
                timeZone = timeZone,
                startsAt = startsAt,
                endsAt = endsAt,
                repeat = repeat,
                changed = false,
                birthYear = birthYear,
            )
    }
}
