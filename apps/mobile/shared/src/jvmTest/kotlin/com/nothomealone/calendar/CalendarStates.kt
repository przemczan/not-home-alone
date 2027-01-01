package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.MadeCalendarFeedLink
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.data.outsideCalendar
import com.nothomealone.calendar.data.outsideEvent
import com.nothomealone.calendar.ui.CalendarUiState
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysUiState
import com.nothomealone.calendar.ui.feed.CalendarFeedUiState
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.calendar.view.ShownTimeZone
import com.nothomealone.calendar.view.birthdaysByMonth
import com.nothomealone.calendar.view.instantAt
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.viewEventsOf
import com.nothomealone.calendar.view.visibleRange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.LocalSignedInMember
import com.nothomealone.shell.MainTabs
import com.nothomealone.shell.noMainTabs
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * The calendar's root as its tests and screenshots draw it: December 2026 of [CalendarFixture]'s family, seen
 * in Warsaw on Monday 21 December at 12:00, with Ola's birthday party on Saturday 26.
 */
object CalendarStates {
    val zone: TimeZone = TimeZone.of(CalendarFixture.FAMILY_ZONE)

    val today: LocalDate = LocalDate(2026, 12, 21)

    /** Saturday 26 December, the day the views pick. */
    val saturday: LocalDate = LocalDate(2026, 12, 26)

    private fun timed(
        id: String,
        title: String,
        start: String,
        end: String,
        people: List<String>,
        place: String = "",
    ): CalendarItem.Occurrence =
        CalendarItem.Occurrence(
            eventId = id,
            occurrence = null,
            title = title,
            place = place,
            category = EventCategory.Event,
            private = false,
            ownerId = "m1",
            participantIds = people,
            repeats = false,
            allDay = false,
            start = start,
            end = end,
            timeZone = CalendarFixture.FAMILY_ZONE,
            startsAt = instantAt(LocalDateTime.parse(start), zone),
            endsAt = instantAt(LocalDateTime.parse(end), zone),
            turns = null,
        )

    private fun allDay(
        id: String,
        title: String,
        date: String,
        people: List<String>,
        category: EventCategory = EventCategory.Event,
        turns: Int? = null,
    ): CalendarItem.Occurrence =
        CalendarItem.Occurrence(
            eventId = id,
            occurrence = date,
            title = title,
            place = "",
            category = category,
            private = false,
            ownerId = "m1",
            participantIds = people,
            repeats = category == EventCategory.Birthday,
            allDay = true,
            start = date,
            end = date,
            timeZone = null,
            startsAt = null,
            endsAt = null,
            turns = turns,
        )

    val items: List<CalendarItem> =
        listOf(
            timed("football", "Football", "2026-12-01T17:00", "2026-12-01T18:00", listOf("m2"), "Orlik"),
            timed("book-club", "Book club", "2026-12-04T19:00", "2026-12-04T21:00", listOf("m1")),
            timed("nativity", "Nativity rehearsal", "2026-12-07T15:00", "2026-12-07T16:00", listOf("m2", "m4"), "School"),
            timed("haircut", "Haircut", "2026-12-11T10:00", "2026-12-11T10:30", listOf("m1")),
            timed("chess", "Chess club", "2026-12-14T16:00", "2026-12-14T17:00", listOf("m3")),
            timed("carols", "Carol concert", "2026-12-18T09:00", "2026-12-18T11:00", listOf("m1", "m4"), "School hall"),
            timed("gym", "Gym", "2026-12-21T07:00", "2026-12-21T08:00", listOf("m2")),
            timed("piano", "Piano", "2026-12-21T16:00", "2026-12-21T17:00", listOf("m4")),
            timed("swimming", "Swimming", "2026-12-22T16:30", "2026-12-22T17:30", listOf("m2", "m4"), "Aquapark"),
            timed("dentist", "Dentist", "2026-12-23T10:30", "2026-12-23T11:30", listOf("m1"), "Kwiatowa clinic"),
            timed("parents", "Parents' evening", "2026-12-23T19:00", "2026-12-23T20:00", listOf("m1", "m2"), "School"),
            timed("shopping", "Last shopping", "2026-12-24T10:00", "2026-12-24T11:00", listOf("m2")),
            timed("presents", "Wrap presents", "2026-12-24T10:30", "2026-12-24T12:00", listOf("m4")),
            timed("wigilia", "Christmas Eve dinner", "2026-12-24T17:00", "2026-12-24T21:00", listOf("m1", "m2", "m3", "m4"), "Babcia's"),
            allDay("christmas", "Christmas Day", "2026-12-25", emptyList()),
            CalendarItem.ProfileBirthday("ola-birthday", "m4", "Ola", saturday, turns = 9),
            timed("ballet", "Ballet", "2026-12-26T09:30", "2026-12-26T10:30", listOf("m4"), "Dance studio"),
            timed("cake", "Pick up the cake", "2026-12-26T11:00", "2026-12-26T12:00", listOf("m2"), "Cukiernia Sowa"),
            timed("party", "Ola's birthday party", "2026-12-26T15:00", "2026-12-26T18:00", listOf("m1", "m4"), "Home"),
            timed("lunch", "Lunch at Babcia's", "2026-12-27T13:00", "2026-12-27T16:00", listOf("m1")),
            allDay("jan-birthday", "Jan's birthday", "2026-12-28", listOf("m3"), EventCategory.Birthday, turns = 10),
            timed(
                "new-year",
                "New Year's Eve party",
                "2026-12-31T20:00",
                "2026-12-31T23:30",
                listOf("m1", "m2", "m3", "m4"),
                "The Kowalskis'",
            ),
        )

    /** [items] with the long words of Polish titles in Christmas week, which a week's narrow days must hold. */
    val withPolishTitles: List<CalendarItem> =
        mapOf(
            "piano" to "Lekcja fortepianu",
            "swimming" to "Basen",
            "dentist" to "Dentysta",
            "parents" to "Wywiadówka",
            "wigilia" to "Wigilia u babci",
            "ballet" to "Balet",
            "cake" to "Odebrać tort",
            "party" to "Urodziny Oli",
            "lunch" to "Niedzielny obiad u dziadków",
        ).let { titles ->
            items.map { item -> if (item is CalendarItem.Occurrence) item.copy(title = titles[item.eventId] ?: item.title) else item }
        }

    /** School, shared, and Work, Anna's own. */
    val outsideCalendars: List<OutsideCalendar> =
        listOf(outsideCalendar(), outsideCalendar(id = "work", name = "Work", colour = "violet", private = true))

    /** What the outside calendars hold in Christmas week. */
    val outsideItems: List<CalendarItem> =
        listOf(
            outsideEvent(id = "break", title = "Winter break", place = "", allDay = true, start = "2026-12-23", end = "2026-12-27"),
            outsideTimed("assembly", "School assembly", "2026-12-21T10:00", "2026-12-21T10:45", "Main hall"),
            outsideTimed("call", "Team call", "2026-12-21T14:00", "2026-12-21T15:00", calendarId = "work"),
            outsideTimed("match", "Charity match", "2026-12-26T09:45", "2026-12-26T11:30", "Orlik"),
        )

    private fun outsideTimed(
        id: String,
        title: String,
        start: String,
        end: String,
        place: String = "",
        calendarId: String = "school",
    ): CalendarItem =
        outsideEvent(
            id = id,
            calendarId = calendarId,
            title = title,
            place = place,
            start = start,
            end = end,
            startsAt = instantAt(LocalDateTime.parse(start), zone),
            endsAt = instantAt(LocalDateTime.parse(end), zone),
        )

    /** The calendar on [view] at [date], with [filter] applied to [items] as the view model applies it. */
    fun state(
        view: CalendarView,
        date: LocalDate = saturday,
        permissions: CalendarPermissions = CalendarFixture.editor,
        filter: MemberFilter = MemberFilter.ShowAll,
        takingPart: Boolean = false,
        shownZone: ShownTimeZone = ShownTimeZone(device = zone, family = zone),
        items: List<CalendarItem> = this.items,
    ): CalendarUiState =
        CalendarUiState(
            view = view,
            date = date,
            today = today,
            range = visibleRange(view, date),
            zone = shownZone,
            events =
                LoadState.Content(
                    viewEventsOf(filter.applyTo(items), shownZone.shown, memberColoursOf(CalendarFixture.members), outsideCalendars),
                    FakeCalendarRepository.LOADED_AT,
                ),
            members = CalendarFixture.members,
            filter = filter,
            takingPart = takingPart,
            permissions = permissions,
        )

    /**
     * The birthdays of the 12 months from [today]: Babcia's, a Birthday event, tomorrow; Ola's profile birthday on
     * Saturday; Jan's Birthday event on the 28th; then Anna's and Tomek's next spring.
     */
    val birthdays: List<UpcomingBirthday> =
        listOf(
            UpcomingBirthday.Event("babcia-birthday", "2026-12-22", "Babcia's birthday", LocalDate(2026, 12, 22), turns = null),
            UpcomingBirthday.Profile("m4", "Ola", saturday, turns = 9),
            UpcomingBirthday.Event("jan-birthday", "2026-12-28", "Jan's birthday", LocalDate(2026, 12, 28), turns = 10),
            UpcomingBirthday.Profile("m1", "Anna", LocalDate(2027, 3, 14), turns = 41),
            UpcomingBirthday.Profile("m2", "Tomek", LocalDate(2027, 5, 3), turns = 43),
        )

    /** Upcoming birthdays on Monday 21 December, as a member with [permissions]. */
    fun upcomingBirthdays(
        permissions: CalendarPermissions = CalendarFixture.editor,
        shown: List<UpcomingBirthday> = birthdays,
    ): UpcomingBirthdaysUiState =
        UpcomingBirthdaysUiState(
            today = today,
            months = LoadState.Content(birthdaysByMonth(shown), FakeCalendarRepository.LOADED_AT),
            members = CalendarFixture.members.associateBy { it.id },
            permissions = permissions,
        )

    /** Anna's phone calendar link: made on 1 December, last fetched this morning. */
    val feedLink: CalendarFeedLink =
        CalendarFeedLink(
            onlyTakingPart = false,
            createdAt = Instant.parse("2026-12-01T17:30:00Z"),
            lastFetchedAt = Instant.parse("2026-12-21T07:15:00Z"),
        )

    /** The phone calendar screen with [link], null with none, and the sheet of a link just made when [made]. */
    fun feed(
        link: CalendarFeedLink? = feedLink,
        made: Boolean = false,
    ): CalendarFeedUiState =
        CalendarFeedUiState(
            link = LoadState.Content(link, FakeCalendarRepository.LOADED_AT),
            made =
                if (made) {
                    val url = FakeCalendarRepository.MADE_LINK_URL
                    MadeCalendarFeedLink(url, url.replace("https://", "webcal://"), onlyTakingPart = false, createdAt = CalendarFixture.NOW)
                } else {
                    null
                },
        )

    /** What the shell gives a tab root's header: Anna, a Parent. */
    private val viewer = SignedInMember("m1", "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal")

    /** Draws [content] in [mode]'s theme with the shell's member, and [tabs] under a main screen. */
    @Composable
    fun Host(
        mode: ThemeMode = ThemeMode.Light,
        tabs: MainTabs = noMainTabs,
        content: @Composable () -> Unit,
    ) {
        NhaTheme(mode) {
            CompositionLocalProvider(
                LocalSignedInMember provides viewer,
                LocalMainTabs provides tabs,
                content = content,
            )
        }
    }
}
