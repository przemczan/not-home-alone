package com.nothomealone.calendar

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.OutsideCalendarError
import com.nothomealone.calendar.data.OutsideCalendarOwner
import com.nothomealone.calendar.data.outsideCalendar
import com.nothomealone.calendar.ui.outside.OutsideCalendarForm
import com.nothomealone.calendar.ui.outside.OutsideCalendarFormKind
import com.nothomealone.calendar.ui.outside.OutsideCalendarsContent
import com.nothomealone.calendar.ui.outside.OutsideCalendarsPanel
import com.nothomealone.calendar.ui.outside.OutsideCalendarsPanelActions
import com.nothomealone.calendar.ui.outside.OutsideCalendarsUiState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlin.time.Instant

/** The family's calendars as Anna sees them: one that didn't update, one being fetched, one hidden and her own. */
internal val sceneCalendars: List<OutsideCalendar> =
    listOf(
        outsideCalendar(
            id = "bins",
            name = "Bin collection",
            colour = "orange",
            lastUpdatedAt = Instant.parse("2026-12-03T06:10:00Z"),
            error = OutsideCalendarError.NotFound,
        ),
        outsideCalendar(
            id = "football",
            name = "Football club",
            colour = "blue",
            owner = OutsideCalendarOwner("m2", "Tomek", removed = false),
        ),
        outsideCalendar(id = "holidays", name = "Public holidays", colour = "red", lastUpdatedAt = null, refreshing = true),
        outsideCalendar(colour = "green", skippedEvents = 3),
        outsideCalendar(id = "books", name = "Book club", colour = "yellow", private = true, hidden = true),
        outsideCalendar(id = "work", name = "Work", colour = "violet", private = true),
    )

/** The outside calendars' screen, with [open] over the list, or a [newForm] filled in. */
@Composable
internal fun OutsideCalendarsScene(
    open: OutsideCalendarsPanel? = null,
    newForm: Boolean = false,
) {
    val form =
        remember {
            OutsideCalendarForm(OutsideCalendarFormKind.Add).apply {
                name.setTextAndPlaceCursorAtEnd("Dance studio")
                link.setTextAndPlaceCursorAtEnd("https://studio.example/dance.ics")
                colour = "pink"
            }
        }
    OutsideCalendarsContent(
        uiState =
            OutsideCalendarsUiState(
                calendars = LoadState.Content(sceneCalendars, FakeCalendarRepository.LOADED_AT),
                open = if (newForm) OutsideCalendarsPanel.Form(form) else open,
                permissions = CalendarFixture.editor,
            ),
        actions = OutsideCalendarsPanelActions(),
        snackbar = rememberSnackbarHostState(),
        now = CalendarFixture.NOW,
        timeZone = CalendarStates.zone,
    )
}
