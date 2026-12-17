package com.nothomealone.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.ui.event.EventFormActions
import com.nothomealone.calendar.ui.event.EventFormContent
import com.nothomealone.calendar.ui.event.EventFormUiState
import com.nothomealone.calendar.ui.event.EventSheetActions
import com.nothomealone.calendar.ui.event.EventSheetContent
import com.nothomealone.calendar.ui.event.EventUiState
import com.nothomealone.calendar.ui.event.ScopeQuestion
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.eventDraftOf
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * An event (design 10.6), the event form (10.7) and the scope a change of a repeating event asks (10.8) in
 * light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`,
 * with [CalendarFixture]'s family and events.
 */
@OptIn(ExperimentalTestApi::class)
class EventScreenshotTest {
    /** Ice skating on Sunday 20 December from 11:00 to 13:00, Anna, Jan and Ola taking part, as the design has it. */
    private val iceSkating: EventDraft =
        newEventDraft(CalendarFixture.NOW, CalendarFixture.FAMILY_ZONE, NewEventStart.At(LocalDateTime(2026, 12, 20, 11, 0)))
            .copy(title = "Ice skating", endTime = LocalTime(13, 0), participantIds = listOf("m1", "m3", "m4"), place = "Hala Orbita")

    private fun form(
        draft: EventDraft,
        isNew: Boolean,
        asking: ScopeQuestion? = null,
    ): EventFormUiState =
        EventFormUiState(
            draft = draft,
            isNew = isNew,
            asking = asking,
            participants = CalendarFixture.participants,
            members = CalendarFixture.members,
            memberId = CalendarFixture.editor.memberId,
            familyZone = CalendarFixture.FAMILY_ZONE,
        )

    private val swimmingDraft = eventDraftOf(CalendarFixture.swimming, CalendarFixture.FAMILY_ZONE)

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "10.6-event" to {
                EventSheetContent(
                    state = rememberBottomSheetState(BottomSheetValue.Expanded),
                    uiState =
                        EventUiState(
                            event = LoadState.Content(CalendarFixture.swimming, FakeCalendarRepository.LOADED_AT),
                            members = CalendarFixture.members,
                            permissions = CalendarFixture.editor,
                        ),
                    shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                    actions = EventSheetActions(),
                )
            },
            "10.7-event-form" to { formScene(form(iceSkating, isNew = true)) },
            "10.7-event-form-edit-repeat" to { formScene(form(swimmingDraft, isNew = false), eventTitle = "Swimming") },
            "10.8-scope" to {
                val changed = swimmingDraft.copy(startTime = LocalTime(17, 0), endTime = LocalTime(18, 0))
                val asking = ScopeQuestion(CalendarEventChanges(start = "2026-12-22T17:00", end = "2026-12-22T18:00"), EventScope.entries)
                formScene(form(changed, isNew = false, asking = asking), eventTitle = "Swimming")
            },
        )

    @Composable
    private fun formScene(
        uiState: EventFormUiState,
        eventTitle: String = "",
    ) {
        EventFormContent(
            state = rememberBottomSheetState(BottomSheetValue.Expanded, fullHeight = true),
            uiState = uiState,
            eventTitle = eventTitle,
            actions = EventFormActions(),
        )
    }

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene() }
                            }
                        }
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
