package com.nothomealone.documents.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.documents.data.DocumentMember
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone

/** Anna on 22 December 2026, with the family of [CalendarFixture], who can all open Documents. */
internal val documentsViewer =
    DocumentsViewer(
        people =
            DocumentPeople(
                members = CalendarFixture.members.associateBy { it.id },
                withAccess = CalendarFixture.members.map { DocumentMember(it.id, it.displayName) },
                ownId = "m1",
            ),
        today = LocalDate(2026, 12, 22),
        zone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
        mayAdd = true,
    )

/** One of Documents' panels over a plain list, as a screen's dock shows it; [panel] answers null once it closed. */
@Composable
internal fun DocumentPanelHost(panel: @Composable (SnackbarHostState) -> DockPanel?) {
    val snackbar = rememberSnackbarHostState()
    ScreenLayout(
        title = "Documents",
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = panel(snackbar)) {
                DockFieldRow(state = rememberTextFieldState(), placeholder = "Find or add a document")
            }
        },
    ) { padding ->
        Column(Modifier.padding(padding)) {
            listOf("Home insurance", "Car inspection", "My passport").forEach { ScreenRow(title = it) }
        }
    }
}
