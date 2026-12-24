package com.nothomealone.calendar.view

import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.member
import com.nothomealone.calendar.view.CalendarViewFixtures.occurrence
import com.nothomealone.calendar.view.CalendarViewFixtures.profileBirthday
import com.nothomealone.members.MemberState
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame
import kotlin.test.assertTrue

class MemberColoursTest {
    // The family in the order its members were added.
    private val colours = memberColoursOf(listOf(member("ann", "red"), member("bob", "orange"), member("cid", "yellow")))

    private fun owned(
        ownerId: String,
        vararg participantIds: String,
        eventId: String = ownerId + participantIds.joinToString(""),
    ) = occurrence(eventId = eventId, ownerId = ownerId, participantIds = participantIds.toList())

    @Test
    fun anItemIsInTheFirstParticipantsColourInFamilyOrderWithADotForEach() {
        assertEquals(ItemColours("orange", listOf("orange", "yellow")), coloursOf(owned("ann", "cid", "bob"), colours))
    }

    @Test
    fun itIsTheOwnersWhenNobodyTakesPart() {
        assertEquals(ItemColours("yellow", listOf("yellow")), coloursOf(owned("cid"), colours))
    }

    @Test
    fun itIsNoneForAMemberNotKnown() {
        assertEquals(ItemColours(null, emptyList()), coloursOf(owned("ann", "zed"), colours))
    }

    @Test
    fun aProfileBirthdayIsInItsMembersColour() {
        assertEquals(ItemColours("orange", listOf("orange")), coloursOf(profileBirthday("bob", "2026-12-24"), colours))
    }

    @Test
    fun aMonthDayShowsEachColourOnceAtMostFour() {
        val family = memberColoursOf(listOf("a", "b", "c", "d", "e").mapIndexed { index, id -> member(id, "colour$index") })
        val events =
            viewEventsOf(
                listOf(
                    occurrence(eventId = "1", participantIds = listOf("a", "b")),
                    occurrence(eventId = "2", participantIds = listOf("b", "c")),
                    occurrence(eventId = "3", participantIds = listOf("d", "e")),
                    occurrence(
                        eventId = "4",
                        participantIds = listOf("e"),
                        startsAt = "2026-10-20T08:00:00Z",
                        endsAt = "2026-10-20T09:00:00Z",
                    ),
                ),
                WARSAW,
                family,
            )

        val dots = dotsByDay(events)

        assertEquals(listOf("colour0", "colour1", "colour2", "colour3"), dots.getValue(LocalDate.parse("2026-10-19")).map { it.colour })
        assertEquals(listOf("colour4"), dots.getValue(LocalDate.parse("2026-10-20")).map { it.colour })
    }

    private val swimming = owned("ann", "bob")
    private val dentist = owned("cid")
    private val dinner = owned("ann", "ann", "cid")
    private val all = listOf(swimming, dentist, dinner)

    @Test
    fun showAllKeepsEverything() {
        assertSame(all, MemberFilter.ShowAll.applyTo(all))
        assertTrue(MemberFilter.ShowAll.showsAll)
    }

    @Test
    fun theFilterKeepsTheEventsAPickedMemberTakesPartIn() {
        assertEquals(listOf(swimming), MemberFilter(listOf("bob")).applyTo(all))
    }

    @Test
    fun itKeepsAnOwnersEventsOnlyWhenNobodyTakesPart() {
        assertEquals(listOf(dentist, dinner), MemberFilter(listOf("cid")).applyTo(all))
        assertEquals(listOf(dinner), MemberFilter(listOf("ann")).applyTo(all))
    }

    @Test
    fun itKeepsTheEventsOfAnyMemberPicked() {
        assertEquals(all, MemberFilter(listOf("bob", "cid")).applyTo(all))
    }

    @Test
    fun profileBirthdaysAlwaysStay() {
        val birthday = profileBirthday("ann", "2026-12-24")

        assertEquals(listOf(swimming, birthday), MemberFilter(listOf("bob")).applyTo(all + birthday))
    }

    @Test
    fun tickingAMemberAgainUnticksThemAndNobodyTickedIsShowAll() {
        val filter = MemberFilter.ShowAll.toggled("bob").toggled("ann")

        assertEquals(listOf("bob", "ann"), filter.picked)
        assertEquals(MemberFilter.ShowAll, filter.toggled("bob").toggled("ann"))
    }

    @Test
    fun aMemberRemovedSinceNoLongerFilters() {
        val filter = MemberFilter(listOf("old", "bob"))

        assertEquals(listOf("bob"), filter.among(listOf(member("ann", "red"), member("bob", "blue"))).picked)
        assertEquals(filter, filter.among(emptyList()))
    }

    @Test
    fun theFilterOffersTheMembersNotRemoved() {
        val members =
            listOf(member("ann", "red"), member("old", "blue", MemberState.Removed), member("new", "teal", MemberState.SetupPending))

        assertEquals(listOf("ann", "new"), pickableMembers(members).map { it.id })
    }
}
