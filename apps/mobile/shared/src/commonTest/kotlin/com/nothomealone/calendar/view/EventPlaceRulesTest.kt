package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.view.CalendarViewFixtures.event
import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

/** An event's place, written or picked as a link (design 10.7), as the web's event form sends it. */
class EventPlaceRulesTest {
    private val family = "Europe/Warsaw"
    private val school = StoredLink("places", "school")
    private val home = StoredLink("places", "home")
    private val schoolLink = ResolvedLink.Available("places", "school", "School", "/places/school")
    private val linked = event().copy(placeLink = schoolLink)
    private val written = event().copy(place = "Pool")

    @Test
    fun anEventWithALinkOpensOnItKeptAsItIs() {
        val draft = eventDraftOf(linked, family)

        assertEquals(PlaceKind.Link, draft.placeKind)
        assertEquals(school, draft.placeLink)
        assertTrue(draft.keepsEventLink)
        assertEquals(CalendarEventChanges(), changesOf(linked, draft))
    }

    @Test
    fun aLinkTheMemberCantOpenIsHeldWithNoItem() {
        val draft = eventDraftOf(event().copy(placeLink = ResolvedLink.NotAvailable("places")), family)

        assertEquals(PlaceKind.Link, draft.placeKind)
        assertNull(draft.placeLink)
        assertTrue(draft.keepsEventLink)
    }

    @Test
    fun aNewEventSendsTheTextOrTheLinkNeverBoth() {
        val draft = newEventDraft(Instant.parse("2026-12-21T12:00:00Z"), family).copy(place = " Rink ")

        assertEquals("Rink", newEventOf(draft).place)
        assertNull(newEventOf(draft).placeLink)

        val picked = draft.withPlaceKind(PlaceKind.Link).withPlaceLink(school)
        assertEquals("", newEventOf(picked).place)
        assertEquals(school, newEventOf(picked).placeLink)

        assertNull(newEventOf(picked.withPlaceKind(PlaceKind.Text)).placeLink)
    }

    @Test
    fun pickingAnotherPlaceSendsIt() {
        val draft = eventDraftOf(linked, family).withPlaceLink(home)

        assertEquals(FieldChange(home), changesOf(linked, draft).placeLink)
    }

    @Test
    fun pickingTheSamePlaceAgainSendsNothing() {
        val draft = eventDraftOf(linked, family).withPlaceLink(school)

        assertNull(changesOf(linked, draft).placeLink)
    }

    @Test
    fun writingThePlaceInsteadClearsTheLink() {
        val draft = eventDraftOf(linked, family).withPlaceKind(PlaceKind.Text).copy(place = "Pool")

        val changes = changesOf(linked, draft)

        assertEquals("Pool", changes.place)
        assertEquals(FieldChange<StoredLink>(null), changes.placeLink)
    }

    @Test
    fun pickingAPlaceInsteadOfTheTextEmptiesIt() {
        val draft = eventDraftOf(written, family).withPlaceKind(PlaceKind.Link).withPlaceLink(school)

        val changes = changesOf(written, draft)

        assertEquals("", changes.place)
        assertEquals(FieldChange(school), changes.placeLink)
    }

    @Test
    fun aWrittenPlaceLeftAsItIsSendsNoLink() {
        assertNull(changesOf(written, eventDraftOf(written, family).copy(title = "Gym")).placeLink)
    }

    @Test
    fun clearingTheEventsLinkSendsNone() {
        val event = event().copy(placeLink = ResolvedLink.NotAvailable("places"))

        val withPicker = eventDraftOf(event, family).withEventLinkCleared(hasPicker = true)
        assertEquals(PlaceKind.Link, withPicker.placeKind)
        assertEquals(FieldChange<StoredLink>(null), changesOf(event, withPicker).placeLink)

        val withoutPicker = eventDraftOf(event, family).withEventLinkCleared(hasPicker = false)
        assertEquals(PlaceKind.Text, withoutPicker.placeKind)
        assertEquals(FieldChange<StoredLink>(null), changesOf(event, withoutPicker).placeLink)
    }

    @Test
    fun theFieldIsTheTextThePickerOrTheEventsOwnLink() {
        val notAvailable = ResolvedLink.NotAvailable("places")
        val newDraft = eventDraftOf(event(), family)
        assertEquals(PlaceField.Text, newDraft.placeField(null, hasPicker = true))
        assertEquals(PlaceField.Picker, newDraft.withPlaceKind(PlaceKind.Link).placeField(null, hasPicker = true))
        // Without a picker, the toggle isn't offered: the text shows.
        assertEquals(PlaceField.Text, newDraft.withPlaceKind(PlaceKind.Link).placeField(null, hasPicker = false))

        val linkedDraft = eventDraftOf(linked, family)
        assertEquals(PlaceField.Picker, linkedDraft.placeField(schoolLink, hasPicker = true))
        // An existing link still shows with no picker to change it.
        assertEquals(PlaceField.Kept(schoolLink), linkedDraft.placeField(schoolLink, hasPicker = false))

        val unopenable = event().copy(placeLink = notAvailable)
        assertEquals(PlaceField.Kept(notAvailable), eventDraftOf(unopenable, family).placeField(notAvailable, hasPicker = true))
    }

    @Test
    fun switchingTheKindIsAChange() {
        val draft = eventDraftOf(written, family)

        assertFalse(draft.hasChangesFrom(draft))
        assertTrue(draft.withPlaceKind(PlaceKind.Link).hasChangesFrom(draft))
    }
}
