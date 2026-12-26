package com.nothomealone.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventSubPanel
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.comments.Comment
import com.nothomealone.comments.commentRowTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LinkedModule
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.links.ResolvedLink
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.location_name
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shell.mainTabs
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDateTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * An event's panels over the calendar: the event, its options, the member's reminders and its comments,
 * the event form with its pickers, and the scope a delete and a change of a repeating event ask, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, with [CalendarFixture]'s family and events.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventScreenshotTest {
    @BeforeTest
    fun setMain() {
        // The comments' view model loads at once on the test's thread, so the picture shows them as loaded.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Swimming at School, a family place, as a link to it. */
    private val swimmingAtSchool: CalendarEvent =
        CalendarFixture.swimming.copy(
            place = "",
            placeLink = ResolvedLink.Available("location", "p-school", "School", "/location/places/p-school"),
        )

    private val swimmingThroughClaude: CalendarEvent =
        CalendarFixture.swimming.copy(
            repeat = null,
            madeThrough =
                MadeThrough(
                    added = ThroughConnection("c2", "Home Assistant", null),
                    changed = ThroughConnection("c1", "Claude", "m1"),
                ),
            createdAt = Instant.parse("2026-12-20T08:52:00Z"),
            updatedAt = Instant.parse("2026-12-21T07:10:00Z"),
        )

    /** Location as a link to one of its items names it. */
    private val linkedModules = mapOf("location" to LinkedModule(Res.string.location_name, Res.drawable.ic_map_pin))

    /** Swimming's panels, or [event]'s, with [over] open over it; with [sendToChat], chat offers Send to chat on it. */
    private fun eventScene(
        over: EventSubPanel? = null,
        event: CalendarEvent = CalendarFixture.swimming,
        permissions: CalendarPermissions = CalendarFixture.editor,
        sendToChat: Boolean = false,
    ): @Composable () -> Unit =
        {
            val host =
                remember {
                    val repository = CalendarFixture.repository(event).apply { commentsState.value = comments }
                    EventPanelHost(event, permissions, repository, fakeItemActionRouter(chatOn = sendToChat))
                        .apply { state.over = over }
                }
            CompositionLocalProvider(LocalLinkedModules provides linkedModules) { host.Content() }
        }

    /** A new event on Tuesday 22 December at 11:00, an empty hour tapped. */
    private val iceSkating = EventFormRequest.New(NewEventStart.At(LocalDateTime(2026, 12, 22, 11, 0)))

    /** The form open for [request] over the calendar, with the family's places to pick from. */
    private fun formScene(request: EventFormRequest): @Composable () -> Unit =
        { remember { EventPanelHost(form = request, placePicker = TestPlaces) }.Content() }

    private fun ComposeUiTest.nameIt() {
        onNode(hasTestTag("event-form-title")).performTextInput("Ice skating")
        onNode(hasText("Anna")).performClick()
        onNode(hasText("Ola")).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.tap(node: SemanticsMatcher) {
        onNode(node).performScrollTo().performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.addEverything() {
        nameIt()
        tap(hasText("Place"))
        onNode(hasText("Aquapark")).performClick()
        waitForIdle()
        tap(hasText("Repeat"))
        onNode(hasTestTag("repeat-set")).performClick()
        waitForIdle()
        tap(hasText("Private"))
        tap(hasText("Category"))
        tap(hasText("Description"))
    }

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "10.6-event" to eventScene(),
            // Its place one of the family's, as a link that opens it on the map, seen by a member who may not edit.
            "10.6-event-view-only" to eventScene(event = swimmingAtSchool, permissions = CalendarFixture.viewer),
            // Added by Home Assistant, then changed by Anna through Claude.
            "10.6-event-made-through" to eventScene(event = swimmingThroughClaude),
            // The options as chat is on, with Send to chat.
            "10.6-event-options" to eventScene(EventSubPanel.Options, sendToChat = true),
            // The default the member gets, to change up to three.
            "10.6-event-my-reminders" to eventScene(EventSubPanel.Reminders),
            "10.6-event-comments" to eventScene(EventSubPanel.Comments),
            "10.6-event-comment-options" to eventScene(EventSubPanel.Comments),
            "10.7-event-form" to formScene(iceSkating),
            // What "Add more" holds, set.
            "10.7-event-form-more" to formScene(iceSkating),
            "10.7-event-form-edit" to formScene(EventFormRequest.Edit(CalendarFixture.swimming)),
            "10.7-event-form-birthday" to formScene(EventFormRequest.New(category = EventCategory.Birthday)),
            "10.7-event-date" to formScene(iceSkating),
            "10.7-event-date-years" to formScene(iceSkating),
            "10.7-event-repeat" to formScene(EventFormRequest.Edit(CalendarFixture.swimming)),
            "10.7-event-repeat-months" to formScene(iceSkating),
            "10.7-event-place" to formScene(iceSkating),
            "10.7-event-time-zone" to formScene(iceSkating),
            "10.7-event-form-reminders" to formScene(iceSkating),
            "10.8-scope-change" to formScene(EventFormRequest.Edit(CalendarFixture.swimming)),
            "10.8-scope" to eventScene(EventSubPanel.Delete),
        )

    /** What a scene does once shown, as a tap that opens a sheet. */
    private val acts: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "10.6-event-comment-options" to { onNode(hasTestTag(commentRowTag("c2"))).performClick() },
            "10.7-event-form" to { nameIt() },
            "10.7-event-form-more" to { addEverything() },
            "10.7-event-date" to { tap(hasTestTag("event-form-starts")) },
            "10.7-event-date-years" to {
                tap(hasTestTag("event-form-starts"))
                tap(hasText("December 2026"))
            },
            "10.7-event-repeat" to { tap(hasTestTag("event-form-repeat")) },
            "10.7-event-repeat-months" to {
                tap(hasText("Repeat"))
                onNode(hasTestTag("repeat-unit-Month")).performClick()
                onNode(hasText("After a number of times")).performClick()
            },
            "10.7-event-place" to {
                tap(hasText("Place"))
                onNode(hasSetTextAction()).performTextInput("aqua")
            },
            "10.7-event-time-zone" to { tap(hasText("Time zone")) },
            "10.7-event-form-reminders" to {
                nameIt()
                tap(hasTestTag("event-form-other-reminder"))
            },
            "10.8-scope-change" to {
                onNode(hasTestTag("event-form-title")).performTextReplacement("Swimming lesson")
                onNode(hasTestTag("event-form-save")).performClick()
            },
        )

    /** Swimming's comments as Anna, a Parent, reads them: Tomek asks, and she answers in two. */
    private val comments =
        LoadState.Content(
            listOf(
                comment("c1", "m2", "Can you take Ola? I'm at work until 17:00.", "2026-12-21T08:12:00Z"),
                comment("c2", "m1", "Yes, I'll bring her goggles too.", "2026-12-21T08:40:00Z"),
                comment("c3", "m1", "And the blue towel.", "2026-12-21T08:41:00Z"),
            ),
            FakeCalendarRepository.LOADED_AT,
        )

    private fun comment(
        id: String,
        authorId: String,
        body: String,
        at: String,
    ) = Comment(id, authorId, body, Instant.parse(at))

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            CalendarStates.Host(mode, mainTabs(selected = "Calendar")) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene() }
                            }
                        }
                        waitForIdle()
                        acts[key]?.invoke(this)
                        waitForIdle()
                        // A sheet and a dialog are popups, roots of their own over the screen's: the last root shows all.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
