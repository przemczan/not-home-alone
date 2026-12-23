package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.view.CalendarViewFixtures.EVENT_ID
import com.nothomealone.calendar.view.CalendarViewFixtures.NEW_YORK
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.allDay
import com.nothomealone.calendar.view.CalendarViewFixtures.member
import com.nothomealone.calendar.view.CalendarViewFixtures.occurrence
import com.nothomealone.calendar.view.CalendarViewFixtures.profileBirthday
import com.nothomealone.links.ResolvedLink
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class OccurrenceViewTest {
    private val colours = memberColoursOf(listOf(member("ann", "red"), member("bob", "orange")))

    private fun clock(text: String) = LocalDateTime.parse(text)

    private fun day(text: String) = LocalDate.parse(text)

    /** A weekly 18:00 in Warsaw, on the given Monday, at the moment it is there. */
    private fun weekly(
        day: String,
        startsAt: String,
        endsAt: String,
    ) = occurrence(
        occurrence = "${day}T18:00",
        start = "${day}T18:00",
        end = "${day}T19:00",
        startsAt = startsAt,
        endsAt = endsAt,
    )

    // Europe leaves summer time on 25 October, America on 1 November: the gap between the clocks is six hours
    // before, five in the week between, and six again after.
    private val weeklies =
        listOf(
            weekly("2026-10-19", "2026-10-19T16:00:00Z", "2026-10-19T17:00:00Z"),
            weekly("2026-10-26", "2026-10-26T17:00:00Z", "2026-10-26T18:00:00Z"),
            weekly("2026-11-02", "2026-11-02T17:00:00Z", "2026-11-02T18:00:00Z"),
        )

    @Test
    fun aWarsawFamilysWeeklyEventShowsOnANewYorkDevicesClockAcrossTheChangesOfTime() {
        val times = viewEventsOf(weeklies, NEW_YORK, colours).map { it.start to it.end }

        assertEquals(
            listOf(
                clock("2026-10-19T12:00") to clock("2026-10-19T13:00"),
                clock("2026-10-26T13:00") to clock("2026-10-26T14:00"),
                clock("2026-11-02T12:00") to clock("2026-11-02T13:00"),
            ),
            times,
        )
    }

    @Test
    fun itShowsAt18InFamilyTime() {
        val starts = viewEventsOf(weeklies, WARSAW, colours).map { it.start }

        assertEquals(listOf(clock("2026-10-19T18:00"), clock("2026-10-26T18:00"), clock("2026-11-02T18:00")), starts)
    }

    @Test
    fun eachOccurrenceOpensAtItsOwnKey() {
        val targets = viewEventsOf(weeklies, NEW_YORK, colours).map { it.target }

        assertEquals(
            listOf("2026-10-19T18:00", "2026-10-26T18:00", "2026-11-02T18:00").map { ViewTarget.Event(EVENT_ID, it) },
            targets,
        )
        assertEquals(3, viewEventsOf(weeklies, NEW_YORK, colours).map { it.key }.toSet().size)
    }

    @Test
    fun anAllDayEventKeepsItsDatesInAnyZoneEndingTheDayAfterItsLast() {
        for (zone in listOf(WARSAW, NEW_YORK, TimeZone.of("Pacific/Kiritimati"))) {
            val event = viewEventsOf(listOf(allDay("2026-12-24T00:00", "2026-12-26T00:00")), zone, colours).single()

            assertEquals(true, event.allDay)
            assertEquals(clock("2026-12-24T00:00"), event.start)
            assertEquals(clock("2026-12-27T00:00"), event.end)
            assertEquals(listOf(day("2026-12-24"), day("2026-12-25"), day("2026-12-26")), event.days())
        }
    }

    @Test
    fun itCarriesTheTitleThePrivacyAndTheColours() {
        val event = viewEventsOf(listOf(occurrence(private = true)), WARSAW, colours).single()

        assertEquals("Swimming", event.title)
        assertEquals(true, event.private)
        assertEquals("orange", event.colour)
        assertEquals(listOf("orange"), event.dots)
        assertEquals(listOf("bob"), event.participantIds)
        assertEquals(false, event.birthday)
    }

    @Test
    fun itsPlaceIsTheTextOrTheTitleOfAPlaceLinkTheMemberMayOpen() {
        val school = ResolvedLink.Available("location", "school", "School", "/location/places/school")
        val places =
            viewEventsOf(
                listOf(
                    occurrence(eventId = "written").copy(place = "Pool"),
                    occurrence(eventId = "linked").copy(placeLink = school),
                    occurrence(eventId = "gone").copy(placeLink = ResolvedLink.NotAvailable("location")),
                ),
                WARSAW,
                colours,
            ).map { it.place }

        assertEquals(listOf("Pool", "School", ""), places)
    }

    @Test
    fun aBirthdayEventIsMarkedWithTheAgeItTurns() {
        val events =
            viewEventsOf(
                listOf(
                    occurrence(category = EventCategory.Birthday, title = "Grandma", turns = 80),
                    occurrence(category = EventCategory.Birthday, title = "Uncle"),
                ),
                WARSAW,
                colours,
            )

        assertEquals(listOf(true to 80, true to null), events.map { it.birthday to it.turns })
    }

    @Test
    fun aProfileBirthdayIsTheMembersDayInTheirColourOpeningTheirProfile() {
        for (zone in listOf(WARSAW, NEW_YORK)) {
            assertEquals(
                listOf(
                    ViewEvent(
                        target = ViewTarget.Profile("bob"),
                        title = "bob",
                        place = "",
                        allDay = true,
                        start = clock("2026-12-24T00:00"),
                        end = clock("2026-12-25T00:00"),
                        colour = "orange",
                        dots = listOf("orange"),
                        private = false,
                        birthday = true,
                        turns = 9,
                        participantIds = listOf("bob"),
                    ),
                ),
                viewEventsOf(listOf(profileBirthday("bob", "2026-12-24", turns = 9)), zone, colours),
            )
        }
    }

    @Test
    fun aDaysItemsAreAllDayFirstThenByStart() {
        val events =
            viewEventsOf(
                listOf(
                    occurrence(eventId = "late", startsAt = "2026-10-19T16:00:00Z", endsAt = "2026-10-19T17:00:00Z"),
                    occurrence(eventId = "early", startsAt = "2026-10-19T06:00:00Z", endsAt = "2026-10-19T07:00:00Z"),
                    allDay("2026-10-19", "2026-10-19", eventId = "holiday"),
                    profileBirthday("bob", "2026-10-19"),
                    occurrence(eventId = "tomorrow", startsAt = "2026-10-20T06:00:00Z", endsAt = "2026-10-20T07:00:00Z"),
                ),
                WARSAW,
                colours,
            )

        assertEquals(
            listOf("event/holiday/-", "member/bob", "event/early/-", "event/late/-"),
            eventsOn(events, day("2026-10-19")).map { it.key },
        )
        assertEquals(
            listOf("member/bob", "event/holiday/-", "event/early/-", "event/late/-"),
            eventsOn(events, day("2026-10-19"), birthdaysFirst = true).map { it.key },
        )
    }

    @Test
    fun aTimedEventFallsOnEachDayItCrossesButNotTheDayItEndsAtMidnight() {
        val overnight =
            viewEventsOf(
                listOf(occurrence(startsAt = "2026-10-19T20:00:00Z", endsAt = "2026-10-20T22:00:00Z")),
                WARSAW,
                colours,
            ).single()

        assertEquals(listOf(day("2026-10-19"), day("2026-10-20")), overnight.days())
        assertEquals(true, overnight.fallsOn(day("2026-10-20")))
        assertEquals(false, overnight.fallsOn(day("2026-10-21")))
    }

    @Test
    fun anEventThatEndsAsItStartsAtMidnightFallsOnThatDay() {
        val midnight = "2026-10-19T22:00:00Z"
        val event = viewEventsOf(listOf(occurrence(startsAt = midnight, endsAt = midnight)), WARSAW, colours).single()

        assertEquals(listOf(false, true), listOf("2026-10-19", "2026-10-20").map { event.fallsOn(day(it)) })
    }

    @Test
    fun theListShowsOnlyTheDaysWithSomethingOn() {
        val events =
            viewEventsOf(
                listOf(allDay("2026-12-24", "2026-12-25"), profileBirthday("bob", "2026-12-03")),
                WARSAW,
                colours,
            )

        val days = listDaysOf(events, visibleRange(CalendarView.Agenda, day("2026-12-01")))

        assertEquals(listOf(day("2026-12-03"), day("2026-12-24"), day("2026-12-25")), days.map { it.date })
        assertEquals(listOf("member/bob"), days.first().events.map { it.key })
    }

    @Test
    fun overlappingBlocksShareTheirColumnsWidth() {
        fun timed(
            id: String,
            from: String,
            to: String,
        ) = occurrence(eventId = id, startsAt = "2026-10-19T$from:00Z", endsAt = "2026-10-19T$to:00Z")
        val events =
            viewEventsOf(
                listOf(
                    // 10:00 to 12:00 and 11:00 to 13:00 overlap; 12:00 to 13:30 takes the first column that frees.
                    timed("a", "08:00", "10:00"),
                    timed("b", "09:00", "11:00"),
                    timed("c", "10:00", "11:30"),
                    // 14:00 to 15:00 overlaps nothing.
                    timed("d", "12:00", "13:00"),
                    allDay("2026-10-19", "2026-10-19", eventId = "holiday"),
                ),
                WARSAW,
                colours,
            )

        val blocks =
            timedBlocksOn(events, day("2026-10-19")).map {
                listOf(it.event.target.key, it.startMinute, it.endMinute, it.column, it.columns)
            }

        assertEquals(
            listOf(
                listOf("event/a/-", 600, 720, 0, 2),
                listOf("event/b/-", 660, 780, 1, 2),
                listOf("event/c/-", 720, 810, 0, 2),
                listOf("event/d/-", 840, 900, 0, 1),
            ),
            blocks,
        )
    }

    @Test
    fun aBlockCrossingMidnightIsCutToEachDay() {
        val events =
            viewEventsOf(listOf(occurrence(startsAt = "2026-10-19T20:00:00Z", endsAt = "2026-10-20T01:00:00Z")), WARSAW, colours)

        assertEquals(listOf(22 * 60 to 24 * 60), timedBlocksOn(events, day("2026-10-19")).map { it.startMinute to it.endMinute })
        assertEquals(listOf(0 to 3 * 60), timedBlocksOn(events, day("2026-10-20")).map { it.startMinute to it.endMinute })
    }

    @Test
    fun whereMoreOverlapThanFitTheLastColumnStandsForTheRest() {
        fun at(
            id: String,
            from: String,
            to: String,
        ) = occurrence(startsAt = "2026-10-19T$from:00Z", endsAt = "2026-10-19T$to:00Z").copy(eventId = id)
        // On Warsaw's clock two hours on: four overlap from 10:00, and one is alone at 14:00.
        val events =
            viewEventsOf(
                listOf(
                    at("a", "08:00", "10:00"),
                    at("b", "08:15", "10:00"),
                    at("c", "08:30", "09:30"),
                    at("d", "08:45", "09:45"),
                    at("e", "12:00", "13:00"),
                ),
                WARSAW,
                colours,
            )

        val blocks = dayBlocksOn(events, day("2026-10-19"), maxColumns = 3)

        assertEquals(listOf(0 to 3, 1 to 3, 2 to 3, 0 to 1), blocks.map { it.column to it.columns })
        val more = assertIs<DayBlock.More>(blocks[2])
        assertEquals(listOf("event/c/-", "event/d/-"), more.events.map { it.key })
        assertEquals(10 * 60 + 30 to 11 * 60 + 45, more.startMinute to more.endMinute)
    }
}
