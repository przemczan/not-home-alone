package com.nothomealone.calendar

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.NewCalendarEvent
import com.nothomealone.calendar.ui.justsayit.EventSuggestionSlot
import com.nothomealone.justsayit.SuggestedThingHost
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.Suggestion
import com.nothomealone.waitFor
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.LocalDateTime
import kotlinx.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** An event "Just say it" suggests, over a family in Warsaw: its own zone, who takes part, and a lost answer. */
@OptIn(ExperimentalTestApi::class)
class EventSuggestionSlotTest {
    private val repository = CalendarFixture.repository()
    private val slot =
        EventSuggestionSlot(repository, FakeMembersRepository(), familyZone = { CalendarFixture.FAMILY_ZONE }, CalendarFixture.clock)

    @Test
    fun aTimedEventIsAddedInItsOwnZoneAsChanged() =
        test(SuggestedPerson("Anna", "m1"), timeZone = "America/New_York") { host ->
            waitUntil { host.look?.supporting == "Monday 28 December, 17:00–18:00 · Kwiatowa clinic · Anna" }

            host.open = SuggestedThingHost.Panel.Change
            waitFor(hasTestTag("event-form-title"))
            onNode(hasTestTag("event-form-title")).performTextReplacement("Orthodontist")
            tap("event-form-starts")
            tap("date-2026-12-29")
            onNode(hasText("Set Tue 29 Dec at 17:00")).performClick()
            waitFor(hasText("Orthodontist"))
            keepChanges()
            waitUntil { host.look?.supporting == "Tuesday 29 December, 17:00–18:00 · Kwiatowa clinic · Anna" }

            assertTrue(runBlocking { host.thing.add() })
            assertEquals(
                NewCalendarEvent(
                    title = "Orthodontist",
                    allDay = false,
                    start = "2026-12-29T17:00",
                    end = "2026-12-29T18:00",
                    description = "",
                    place = "Kwiatowa clinic",
                    category = EventCategory.Event,
                    timeZone = "America/New_York",
                    participantIds = listOf("m1"),
                    private = false,
                    repeat = null,
                    birthYear = null,
                ),
                repository.created.single(),
            )
        }

    @Test
    fun somebodyUnknownIsChosenBeforeItIsAdded() =
        test(SuggestedPerson("Anna", "m1"), SuggestedPerson("Kasia", null), SuggestedPerson("Ola", null)) { host ->
            waitUntil {
                host.look?.choice?.question == "“Kasia” isn't in your family here. “Ola” isn't in your family here. Who takes part?"
            }
            assertFalse(runBlocking { host.thing.add() })
            assertTrue(repository.created.isEmpty())

            host.open = SuggestedThingHost.Panel.Choose
            waitFor(hasText("Tomek"))
            onNode(hasText("Tomek")).performClick()
            keepChanges()
            waitUntil { host.look?.let { it.choice == null && it.supporting?.endsWith("Anna, Tomek") == true } == true }

            assertTrue(runBlocking { host.thing.add() })
            val created = repository.created.single()
            assertEquals(listOf("m1", "m2"), created.participantIds)
            // The sentence gave no zone, so the times are the family's.
            assertEquals(CalendarFixture.FAMILY_ZONE, created.timeZone)
        }

    @Test
    fun withoutAnAnswerItMayBeAddedAlready() =
        test { host ->
            repository.failure = IOException("Connection reset")

            assertFalse(runBlocking { host.thing.add() })
            waitUntil {
                host.look?.failure == "The server didn't answer, so this may be added already. Check before you try again."
            }
        }

    /** The dentist on Monday 28 December at 17:00, [people] taking part, tall enough that nothing scrolls. */
    private fun test(
        vararg people: SuggestedPerson,
        timeZone: String? = null,
        block: ComposeUiTest.(SuggestedThingHost) -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1600) {
        val time = Suggestion.EventTime.Timed(LocalDateTime(2026, 12, 28, 17, 0), LocalDateTime(2026, 12, 28, 18, 0), timeZone)
        val suggestion = Suggestion.Event("Dentist", "Kwiatowa clinic", time, people.toList())
        val host = SuggestedThingHost(assertNotNull(slot.suggestedOf(suggestion)))
        setContent { host.Content() }
        block(host)
    }

    private fun ComposeUiTest.tap(tag: String) {
        waitFor(hasTestTag(tag))
        onNode(hasTestTag(tag)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.keepChanges() {
        onNode(hasText("Keep the changes")).performClick()
        waitForIdle()
    }
}
