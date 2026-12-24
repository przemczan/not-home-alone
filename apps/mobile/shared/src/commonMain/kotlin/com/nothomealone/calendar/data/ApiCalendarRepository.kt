package com.nothomealone.calendar.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AddCalendarEventCommentRequest
import com.nothomealone.api.models.AddOutsideCalendarRequest
import com.nothomealone.api.models.ChangeOutsideCalendarRequest
import com.nothomealone.api.models.HideOutsideCalendarRequest
import com.nothomealone.api.models.MakeCalendarFeedLinkRequest
import com.nothomealone.api.models.SetMyCalendarFeedLinkRequest
import com.nothomealone.api.models.SetMyEventRemindersRequest
import com.nothomealone.comments.Comment
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.LocalDate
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

    override val reminderSettings: Flow<LoadState<CalendarReminderSettings>> =
        queryCache.observe(CalendarQueries.REMINDER_SETTINGS) { api().getCalendarReminderSettings().body().toReminderSettings() }

    override val feedLink: Flow<LoadState<CalendarFeedLink?>> =
        queryCache.observe(CalendarQueries.FEED_LINK) {
            api()
                .getMyCalendarFeedLink()
                .body()
                .link
                ?.toFeedLink()
        }

    override val outsideCalendars: Flow<LoadState<List<OutsideCalendar>>> =
        queryCache.observe(CalendarQueries.OUTSIDE_CALENDARS) { api().listOutsideCalendars().toOutsideCalendars() }

    override suspend fun refreshReminderSettings() = queryCache.refresh(CalendarQueries.REMINDER_SETTINGS)

    override suspend fun refreshFeedLink() = queryCache.refresh(CalendarQueries.FEED_LINK)

    override fun occurrences(range: OccurrenceRange): Flow<LoadState<List<CalendarItem>>> {
        require(range.from <= range.to) { "The range ends before it starts" }
        require(range.from.daysUntil(range.to) < OCCURRENCE_RANGE_MAX_DAYS) {
            "A range covers at most $OCCURRENCE_RANGE_MAX_DAYS days"
        }
        return queryCache.observe(CalendarQueries.occurrences(range)) {
            api()
                .listCalendarOccurrences(range.from, range.to, range.timeZone, takingPartOf(range), OUTSIDE_EVENTS)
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

    override fun upcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    ): Flow<LoadState<List<UpcomingBirthday>>> {
        require(from <= to) { "The range ends before it starts" }
        require(from.daysUntil(to) < OCCURRENCE_RANGE_MAX_DAYS) { "A range covers at most $OCCURRENCE_RANGE_MAX_DAYS days" }
        return queryCache.observe(CalendarQueries.birthdays(from, to)) {
            api()
                .listUpcomingBirthdays(from, to)
                .body()
                .birthdays
                .map { it.toUpcomingBirthday() }
        }
    }

    override suspend fun refreshUpcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    ) = queryCache.refresh(CalendarQueries.birthdays(from, to))

    override suspend fun setReminderSettings(settings: CalendarReminderSettings): CalendarReminderSettings {
        val saved = api().setCalendarReminderSettings(settings.toApi()).body().toReminderSettings()
        queryCache.put(CalendarQueries.REMINDER_SETTINGS, saved)
        // Every event's reminders that follow a default change with it.
        queryCache.invalidate(CalendarQueries.MY_REMINDERS)
        return saved
    }

    override fun myReminders(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<MyEventReminders>> =
        queryCache.observe(CalendarQueries.myReminders(eventId, occurrence)) {
            api()
                .getMyEventReminders(eventId, occurrence)
                .body()
                .toMyEventReminders()
        }

    override suspend fun setMyReminders(
        eventId: String,
        occurrence: String?,
        choices: List<ReminderChoice>,
    ): MyEventReminders {
        val request = SetMyEventRemindersRequest(choices.map { it.toApiChoice() })
        return remindersChanged(eventId, occurrence, api().setMyEventReminders(eventId, request, occurrence).body().toMyEventReminders())
    }

    override suspend fun resetMyReminders(
        eventId: String,
        occurrence: String?,
    ): MyEventReminders =
        remindersChanged(eventId, occurrence, api().resetMyEventReminders(eventId, occurrence).body().toMyEventReminders())

    override suspend fun findEvents(query: String): FoundEvents =
        api().searchCalendarEvents(query.trim().take(SEARCH_QUERY_MAX_LENGTH)).body().toFoundEvents()

    override fun comments(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<List<Comment>>> =
        queryCache.observe(CalendarQueries.comments(eventId, occurrence)) {
            api()
                .listCalendarEventComments(eventId, occurrence)
                .body()
                .comments
                .map { it.toComment() }
        }

    override suspend fun refreshComments(
        eventId: String,
        occurrence: String?,
    ) = queryCache.refresh(CalendarQueries.comments(eventId, occurrence))

    override suspend fun addComment(
        eventId: String,
        occurrence: String?,
        body: String,
    ) {
        api().addCalendarEventComment(eventId, AddCalendarEventCommentRequest(body), occurrence)
        queryCache.invalidate(CalendarQueries.comments(eventId, occurrence))
    }

    override suspend fun deleteComment(
        eventId: String,
        occurrence: String?,
        commentId: String,
    ) {
        api().deleteCalendarEventComment(eventId, commentId)
        queryCache.invalidate(CalendarQueries.comments(eventId, occurrence))
    }

    override suspend fun makeFeedLink(onlyTakingPart: Boolean): MadeCalendarFeedLink {
        val made = api().makeCalendarFeedLink(MakeCalendarFeedLinkRequest(onlyTakingPart)).body().toMadeFeedLink()
        // The cache keeps the link without its secret; the address stays with the caller alone.
        queryCache.put(CalendarQueries.FEED_LINK, CalendarFeedLink(made.onlyTakingPart, made.createdAt, lastFetchedAt = null))
        return made
    }

    override suspend fun setFeedLink(onlyTakingPart: Boolean): CalendarFeedLink {
        val link = api().setMyCalendarFeedLink(SetMyCalendarFeedLinkRequest(onlyTakingPart)).body().toFeedLink()
        queryCache.put(CalendarQueries.FEED_LINK, link)
        return link
    }

    override suspend fun turnOffFeed() {
        api().turnOffCalendarFeed()
        queryCache.put(CalendarQueries.FEED_LINK, null)
    }

    override suspend fun refreshOutsideCalendars() = queryCache.refresh(CalendarQueries.OUTSIDE_CALENDARS)

    override suspend fun addOutsideCalendar(
        link: String,
        name: String,
        colour: String,
        private: Boolean,
    ): OutsideCalendar =
        outsideCalendarChanged {
            val request = AddOutsideCalendarRequest(link.trim(), name.trim(), AddOutsideCalendarRequest.Colour.valueOf(colour), private)
            api().addOutsideCalendar(request).toOutsideCalendar()
        }

    override suspend fun changeOutsideCalendar(
        calendarId: String,
        name: String,
        colour: String,
    ): OutsideCalendar =
        outsideCalendarChanged {
            val request = ChangeOutsideCalendarRequest(name.trim(), ChangeOutsideCalendarRequest.Colour.valueOf(colour))
            api().changeOutsideCalendar(calendarId, request).toOutsideCalendar()
        }

    override suspend fun replaceOutsideCalendarLink(
        calendarId: String,
        link: String,
    ): OutsideCalendar =
        outsideCalendarChanged {
            api().changeOutsideCalendar(calendarId, ChangeOutsideCalendarRequest(link = link.trim())).toOutsideCalendar()
        }

    override suspend fun shareOutsideCalendar(calendarId: String): OutsideCalendar =
        outsideCalendarChanged { api().shareOutsideCalendar(calendarId).toOutsideCalendar() }

    override suspend fun refreshOutsideCalendar(calendarId: String): OutsideCalendar =
        outsideCalendarChanged { api().refreshOutsideCalendar(calendarId).toOutsideCalendar() }

    override suspend fun hideOutsideCalendar(
        calendarId: String,
        hidden: Boolean,
    ): OutsideCalendar =
        outsideCalendarChanged { api().hideOutsideCalendar(calendarId, HideOutsideCalendarRequest(hidden)).toOutsideCalendar() }

    override suspend fun removeOutsideCalendar(calendarId: String) {
        outsideCalendarChanged { api().removeOutsideCalendar(calendarId) }
    }

    /**
     * Sends a change to an outside calendar, then loads the list and the occurrences, which hold its events, again. So
     * does one the server refused, as what the phone shows may be out of date, such as a calendar that is gone.
     */
    private suspend fun <T> outsideCalendarChanged(send: suspend () -> T): T {
        val answer =
            try {
                refusedOutsideCalendar { send() }
            } catch (refused: OutsideCalendarException) {
                if (refused.refusal == OutsideCalendarRefusal.Forbidden) outsideCalendarsOutdated()
                throw refused
            } catch (problem: ApiProblemException) {
                if (problem.isNotFound()) outsideCalendarsOutdated()
                throw problem
            }
        outsideCalendarsOutdated()
        return answer
    }

    private fun outsideCalendarsOutdated() {
        queryCache.invalidate(CalendarQueries.OUTSIDE_CALENDARS)
        queryCache.invalidate(CalendarQueries.OCCURRENCES)
    }

    /** Keeps the server's answer as the occurrence's own; another occurrence of the event loads again. */
    private suspend fun remindersChanged(
        eventId: String,
        occurrence: String?,
        reminders: MyEventReminders,
    ): MyEventReminders {
        queryCache.invalidate(CalendarQueries.myReminders(eventId))
        queryCache.put(CalendarQueries.myReminders(eventId, occurrence), reminders)
        return reminders
    }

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
        queryCache.invalidate(CalendarQueries.MY_REMINDERS)
    }

    private fun api(): DefaultApi = signedInApi.api()
}

/** The server leaves outside events out unless asked, for apps that don't know them. */
private val OUTSIDE_EVENTS = DefaultApi.OutsideListCalendarOccurrences.`true`

/** Only the events the member takes part in, or the server's default of every event. */
private fun takingPartOf(range: OccurrenceRange): DefaultApi.TakingPartListCalendarOccurrences? =
    DefaultApi.TakingPartListCalendarOccurrences.`true`.takeIf { range.takingPart }

/**
 * Runs [send], turning a refused form, a 4xx problem of one of [EventFormError]'s types or a place link no longer
 * available, into [EventFormException].
 */
private inline fun <T> refusedForm(send: () -> T): T =
    try {
        send()
    } catch (problem: ApiProblemException) {
        throw problem.eventFormError()?.let { EventFormException(it, problem) } ?: problem
    }

private fun ApiProblemException.eventFormError(): EventFormError? =
    problem
        .takeIf { it.status in CLIENT_ERRORS && it.type.startsWith(PROBLEM_TYPE_PREFIX) }
        ?.let { problem ->
            // A place picked that can't be any more is a reason of the form's own validation failing.
            if (problem.type == VALIDATION_FAILED_PROBLEM && EventFormError.PlaceLinkNotAvailable.code in problem.reasons) {
                EventFormError.PlaceLinkNotAvailable
            } else {
                EventFormError.of(problem.type.removePrefix(PROBLEM_TYPE_PREFIX))
            }
        }

/** A problem's type is its code under this path (packages/contracts/src/problem.ts). */
private const val PROBLEM_TYPE_PREFIX = "/problems/"
private const val VALIDATION_FAILED_PROBLEM = "/problems/validation-failed"
private val CLIENT_ERRORS = 400..499
