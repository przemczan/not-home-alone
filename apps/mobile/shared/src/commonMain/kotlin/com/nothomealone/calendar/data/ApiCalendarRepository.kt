package com.nothomealone.calendar.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.daysUntil

class ApiCalendarRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : CalendarRepository {
    // Made once, so screens collecting it again share one load.
    override val participants: Flow<LoadState<List<CalendarParticipant>>> =
        queryCache.observe(CalendarQueries.PARTICIPANTS) {
            api()
                .listCalendarParticipants()
                .body()
                .participants
                .mapNotNull { it.toCalendarParticipant() }
        }

    override fun occurrences(range: OccurrenceRange): Flow<LoadState<List<CalendarItem>>> {
        require(range.from <= range.to) { "The range ends before it starts" }
        require(range.from.daysUntil(range.to) < OCCURRENCE_RANGE_MAX_DAYS) {
            "A range covers at most $OCCURRENCE_RANGE_MAX_DAYS days"
        }
        return queryCache.observe(CalendarQueries.occurrences(range)) {
            api()
                .listCalendarOccurrences(range.from, range.to, range.timeZone, takingPartOf(range))
                .body()
                .occurrences
                .map { it.toCalendarItem() }
        }
    }

    override fun event(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<CalendarEvent>> =
        queryCache.observe(CalendarQueries.event(eventId, occurrence)) {
            api()
                .getCalendarEvent(eventId, occurrence)
                .body()
                .toCalendarEvent()
        }

    override suspend fun refreshOccurrences(range: OccurrenceRange) = queryCache.refresh(CalendarQueries.occurrences(range))

    override suspend fun refreshEvent(
        eventId: String,
        occurrence: String?,
    ) = queryCache.refresh(CalendarQueries.event(eventId, occurrence))

    override suspend fun createEvent(event: NewCalendarEvent): CalendarEvent =
        changed(refusedForm { api().createCalendarEvent(event.toCreateRequest()).body().toCalendarEvent() })

    override suspend fun changeEvent(
        eventId: String,
        changes: CalendarEventChanges,
        scope: EventScope?,
        occurrence: String?,
    ): CalendarEvent {
        val body = changeRequestBody(changes, scope, occurrence)
        val event =
            refusedForm {
                signedInApi
                    .api(::CalendarApi)
                    .changeCalendarEvent(eventId, body)
                    .body()
                    .toCalendarEvent()
            }
        return changed(event)
    }

    override suspend fun deleteEvent(
        eventId: String,
        scope: EventScope?,
        occurrence: String?,
    ) {
        api().deleteCalendarEvent(eventId, scope?.let { DefaultApi.ScopeDeleteCalendarEvent.valueOf(it.apiValue) }, occurrence)
        // The deleted event's own key is invalidated too: its screen closes, and another occurrence's loads again.
        invalidateEvents()
    }

    override suspend fun shareEvent(eventId: String): CalendarEvent = changed(api().shareCalendarEvent(eventId).body().toCalendarEvent())

    /**
     * Loads the lists and every event again, which a change to a series can move, then keeps the server's answer
     * as its event's own, which the invalidation would otherwise load again.
     */
    private suspend fun changed(event: CalendarEvent): CalendarEvent {
        invalidateEvents()
        queryCache.put(CalendarQueries.event(event.id, event.occurrence), event)
        return event
    }

    private fun invalidateEvents() {
        queryCache.invalidate(CalendarQueries.OCCURRENCES)
        queryCache.invalidate(CalendarQueries.BIRTHDAYS)
        queryCache.invalidate(CalendarQueries.EVENT)
    }

    private fun api(): DefaultApi = signedInApi.api()
}

/** Only the events the member takes part in, or the server's default of every event. */
private fun takingPartOf(range: OccurrenceRange): DefaultApi.TakingPartListCalendarOccurrences? =
    DefaultApi.TakingPartListCalendarOccurrences.`true`.takeIf { range.takingPart }

/** Runs [send], turning a refused form, a 4xx problem of one of [EventFormError]'s types, into [EventFormException]. */
private inline fun <T> refusedForm(send: () -> T): T =
    try {
        send()
    } catch (problem: ApiProblemException) {
        throw problem.eventFormError()?.let { EventFormException(it, problem) } ?: problem
    }

private fun ApiProblemException.eventFormError(): EventFormError? =
    problem
        .takeIf { it.status in CLIENT_ERRORS && it.type.startsWith(PROBLEM_TYPE_PREFIX) }
        ?.let { EventFormError.of(it.type.removePrefix(PROBLEM_TYPE_PREFIX)) }

/** A problem's type is its code under this path (packages/contracts/src/problem.ts). */
private const val PROBLEM_TYPE_PREFIX = "/problems/"
private val CLIENT_ERRORS = 400..499
