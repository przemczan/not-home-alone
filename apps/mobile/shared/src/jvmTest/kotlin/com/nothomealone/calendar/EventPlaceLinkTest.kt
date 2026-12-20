package com.nothomealone.calendar

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.ui.event.EventSheetActions
import com.nothomealone.calendar.ui.event.EventSheetContent
import com.nothomealone.calendar.ui.event.EventUiState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ResolvedLink
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** An event's place on its sheet (design 10.6): written, it opens the maps app; linked, it opens in the app. */
@OptIn(ExperimentalTestApi::class)
class EventPlaceLinkTest {
    private val opened = mutableListOf<String>()

    private fun show(event: CalendarEvent) =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            setContent {
                NhaTheme {
                    EventSheetContent(
                        state = rememberBottomSheetState(BottomSheetValue.Expanded),
                        uiState =
                            EventUiState(
                                event = LoadState.Content(event, FakeCalendarRepository.LOADED_AT),
                                members = CalendarFixture.members,
                                permissions = CalendarFixture.editor,
                            ),
                        shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                        actions =
                            EventSheetActions(
                                onOpenPlace = { opened += "maps $it" },
                                onOpenLink = { opened += "app $it" },
                            ),
                    )
                }
            }
            waitForIdle()
            if (event.placeLink == null) {
                onNode(hasTestTag("event-place")).performClick()
            } else {
                onNode(hasTestTag("event-place-link")).performClick()
            }
        }

    @Test
    fun aWrittenPlaceOpensTheMapsApp() {
        show(CalendarFixture.swimming.copy(place = "Pool"))

        assertEquals(listOf("maps Pool"), opened)
    }

    @Test
    fun aLinkedPlaceOpensInTheAppAtItsPath() {
        show(
            CalendarFixture.swimming.copy(
                place = "",
                placeLink = ResolvedLink.Available("location", "p1", "School", "/location/places/p1"),
            ),
        )

        assertEquals(listOf("app /location/places/p1"), opened)
    }

    @Test
    fun aLinkedPlaceTheMemberCantOpenSaysSo() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            setContent {
                NhaTheme {
                    EventSheetContent(
                        state = rememberBottomSheetState(BottomSheetValue.Expanded),
                        uiState =
                            EventUiState(
                                event =
                                    LoadState.Content(
                                        CalendarFixture.swimming.copy(place = "", placeLink = ResolvedLink.NotAvailable("location")),
                                        FakeCalendarRepository.LOADED_AT,
                                    ),
                                members = CalendarFixture.members,
                                permissions = CalendarFixture.editor,
                            ),
                        shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                        actions = EventSheetActions(onOpenLink = { opened += it }),
                    )
                }
            }
            waitForIdle()

            onNode(hasText("Not available")).assertExists()
            onNode(hasTestTag("event-place")).assertDoesNotExist()
        }
}
