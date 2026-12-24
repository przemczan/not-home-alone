package com.nothomealone.calendar

import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventFormException
import com.nothomealone.calendar.data.EventParticipant
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.FoundEvents
import com.nothomealone.calendar.data.MadeCalendarFeedLink
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.NewCalendarEvent
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.data.ReminderSource
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.data.outsideCalendar
import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.repeat.Repeat
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.time.Instant

/**
 * A [CalendarRepository] the calendar's tests drive: its items, event and participants are set directly in
 * their states, whatever range or event is asked for, and so are the birthdays, reminders, comments and feed link;
 * every write is recorded ([created], [changes], [deletes], [shares], [reminderWrites], [settingsWrites],
 * [addedComments], [deletedComments], [feedWrites]) and every refresh in [refreshes]. [failNextSave] refuses the next create or change with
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
    val birthdaysState = MutableStateFlow<LoadState<List<UpcomingBirthday>>>(LoadState.Content(emptyList(), LOADED_AT))
    val reminderSettingsState = MutableStateFlow<LoadState<CalendarReminderSettings>>(LoadState.Content(DEFAULT_SETTINGS, LOADED_AT))
    val myRemindersState = MutableStateFlow<LoadState<MyEventReminders>>(LoadState.Content(DEFAULT_REMINDERS, LOADED_AT))
    val commentsState = MutableStateFlow<LoadState<List<Comment>>>(LoadState.Content(emptyList(), LOADED_AT))
    val feedLinkState = MutableStateFlow<LoadState<CalendarFeedLink?>>(LoadState.Content(null, LOADED_AT))

    val outsideCalendarsState = MutableStateFlow<LoadState<List<OutsideCalendar>>>(LoadState.Content(emptyList(), LOADED_AT))

    /** Each change to an outside calendar, such as "hide school true"; a link sent is only in [sentLinks]. */
    val outsideWrites = mutableListOf<String>()
    val sentLinks = mutableListOf<String>()

    /** The birthday ranges asked for, in order. */
    val birthdayRanges = mutableListOf<Pair<LocalDate, LocalDate>>()

    /** Each reminders write: the choices set, or null for "Use my default". */
    val reminderWrites = mutableListOf<ReminderWrite>()
    val settingsWrites = mutableListOf<CalendarReminderSettings>()
    val addedComments = mutableListOf<String>()
    val deletedComments = mutableListOf<String>()

    /** Each feed write: "make true", "set false", "off". */
    val feedWrites = mutableListOf<String>()

    /** The ranges the occurrences were asked for, in order. */
    val ranges = mutableListOf<OccurrenceRange>()
    val refreshes = mutableListOf<String>()

    /** The texts searched for, in order; each answers [found]. */
    val searches = mutableListOf<String>()
    var found = FoundEvents(events = emptyList(), total = 0)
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

    data class ReminderWrite(
        val eventId: String,
        val occurrence: String?,
        val choices: List<ReminderChoice>?,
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

    override suspend fun findEvents(query: String): FoundEvents {
        searches += query
        failure?.let { throw it }
        return found
    }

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

    override fun upcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    ): Flow<LoadState<List<UpcomingBirthday>>> {
        birthdayRanges += from to to
        return birthdaysState
    }

    override suspend fun refreshUpcomingBirthdays(
        from: LocalDate,
        to: LocalDate,
    ) {
        refreshes += "birthdays $from $to"
    }

    override val reminderSettings: Flow<LoadState<CalendarReminderSettings>> = reminderSettingsState

    override suspend fun setReminderSettings(settings: CalendarReminderSettings): CalendarReminderSettings {
        failure?.let { throw it }
        settingsWrites += settings
        reminderSettingsState.value = LoadState.Content(settings, LOADED_AT)
        return settings
    }

    override fun myReminders(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<MyEventReminders>> = myRemindersState

    override suspend fun setMyReminders(
        eventId: String,
        occurrence: String?,
        choices: List<ReminderChoice>,
    ): MyEventReminders {
        failure?.let { throw it }
        reminderWrites += ReminderWrite(eventId, occurrence, choices)
        val kind = (myRemindersState.value as? LoadState.Content)?.data?.kind ?: ReminderKind.Timed
        return MyEventReminders(own = choices, kind = kind, source = ReminderSource.Own, effective = choices).also {
            myRemindersState.value = LoadState.Content(it, LOADED_AT)
        }
    }

    override suspend fun resetMyReminders(
        eventId: String,
        occurrence: String?,
    ): MyEventReminders {
        failure?.let { throw it }
        reminderWrites += ReminderWrite(eventId, occurrence, null)
        myRemindersState.value = LoadState.Content(DEFAULT_REMINDERS, LOADED_AT)
        return DEFAULT_REMINDERS
    }

    override fun comments(
        eventId: String,
        occurrence: String?,
    ): Flow<LoadState<List<Comment>>> = commentsState

    override suspend fun refreshComments(
        eventId: String,
        occurrence: String?,
    ) {
        refreshes += "comments $eventId $occurrence"
    }

    override suspend fun addComment(
        eventId: String,
        occurrence: String?,
        body: String,
    ) {
        failure?.let { throw it }
        addedComments += body
    }

    override suspend fun deleteComment(
        eventId: String,
        occurrence: String?,
        commentId: String,
    ) {
        failure?.let { throw it }
        deletedComments += commentId
    }

    override val feedLink: Flow<LoadState<CalendarFeedLink?>> = feedLinkState

    override suspend fun refreshReminderSettings() {
        refreshes += "reminder settings"
    }

    override suspend fun refreshFeedLink() {
        refreshes += "feed link"
    }

    override suspend fun makeFeedLink(onlyTakingPart: Boolean): MadeCalendarFeedLink {
        failure?.let { throw it }
        feedWrites += "make $onlyTakingPart"
        feedLinkState.value = LoadState.Content(CalendarFeedLink(onlyTakingPart, LOADED_AT, null), LOADED_AT)
        return MadeCalendarFeedLink(MADE_LINK_URL, MADE_LINK_URL.replace("https://", "webcal://"), onlyTakingPart, LOADED_AT)
    }

    override suspend fun setFeedLink(onlyTakingPart: Boolean): CalendarFeedLink {
        failure?.let { throw it }
        feedWrites += "set $onlyTakingPart"
        return CalendarFeedLink(onlyTakingPart, LOADED_AT, null).also { feedLinkState.value = LoadState.Content(it, LOADED_AT) }
    }

    override suspend fun turnOffFeed() {
        failure?.let { throw it }
        feedWrites += "off"
        feedLinkState.value = LoadState.Content(null, LOADED_AT)
    }

    override val outsideCalendars: Flow<LoadState<List<OutsideCalendar>>> = outsideCalendarsState

    override suspend fun refreshOutsideCalendars() {
        refreshes += "outside calendars"
    }

    override suspend fun addOutsideCalendar(
        link: String,
        name: String,
        colour: String,
        private: Boolean,
    ): OutsideCalendar {
        failure?.let { throw it }
        sentLinks += link
        outsideWrites += "add $name $colour $private"
        val added = outsideCalendar(id = "new", name = name, colour = colour, private = private, lastUpdatedAt = null, refreshing = true)
        setOutsideCalendars { it + added }
        return added
    }

    override suspend fun changeOutsideCalendar(
        calendarId: String,
        name: String,
        colour: String,
    ): OutsideCalendar = outsideChange("change $calendarId $name $colour", calendarId) { it.copy(name = name, colour = colour) }

    override suspend fun replaceOutsideCalendarLink(
        calendarId: String,
        link: String,
    ): OutsideCalendar {
        val changed = outsideChange("replace link $calendarId", calendarId) { it.copy(refreshing = true) }
        sentLinks += link
        return changed
    }

    override suspend fun shareOutsideCalendar(calendarId: String): OutsideCalendar =
        outsideChange("share $calendarId", calendarId) { it.copy(private = false) }

    override suspend fun refreshOutsideCalendar(calendarId: String): OutsideCalendar =
        outsideChange("refresh $calendarId", calendarId) { it.copy(refreshing = true) }

    override suspend fun hideOutsideCalendar(
        calendarId: String,
        hidden: Boolean,
    ): OutsideCalendar = outsideChange("hide $calendarId $hidden", calendarId) { it.copy(hidden = hidden) }

    override suspend fun removeOutsideCalendar(calendarId: String) {
        failure?.let { throw it }
        outsideWrites += "remove $calendarId"
        setOutsideCalendars { calendars -> calendars.filterNot { it.id == calendarId } }
    }

    /** Records [write] and makes [change] to the calendar in [outsideCalendarsState], as the list loaded again has it. */
    private fun outsideChange(
        write: String,
        calendarId: String,
        change: (OutsideCalendar) -> OutsideCalendar,
    ): OutsideCalendar {
        failure?.let { throw it }
        outsideWrites += write
        setOutsideCalendars { calendars -> calendars.map { if (it.id == calendarId) change(it) else it } }
        return (outsideCalendarsState.value as LoadState.Content).data.first { it.id == calendarId }
    }

    private fun setOutsideCalendars(change: (List<OutsideCalendar>) -> List<OutsideCalendar>) {
        val calendars = (outsideCalendarsState.value as? LoadState.Content)?.data.orEmpty()
        outsideCalendarsState.value = LoadState.Content(change(calendars), LOADED_AT)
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

        const val MADE_LINK_URL = "https://home.example/api/v1/calendar/feed/abcdefghijkl_secret.ics"

        /** A member who never changed their defaults: 1 hour before, the day before at 18:00, on the day at 08:00. */
        val DEFAULT_SETTINGS: CalendarReminderSettings =
            CalendarReminderSettings(
                timed = ReminderChoice.Timed(60),
                allDay = ReminderChoice.Day(1, LocalTime(18, 0)),
                birthdays = ReminderChoice.Day(0, LocalTime(8, 0)),
            )

        /** A timed event's reminders as the member's default gives them: 1 hour before. */
        val DEFAULT_REMINDERS: MyEventReminders =
            MyEventReminders(
                own = null,
                kind = ReminderKind.Timed,
                source = ReminderSource.Default,
                effective = listOf(ReminderChoice.Timed(60)),
            )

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
