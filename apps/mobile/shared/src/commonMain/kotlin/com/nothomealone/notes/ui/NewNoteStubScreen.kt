package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_new_note_title
import com.nothomealone.shell.ComingSoonScreen
import com.nothomealone.shell.ShellNavigator
import org.jetbrains.compose.resources.stringResource

/**
 * A new note (design 8.3) until the editor's Task gives it its screen: "Coming to the app", with the web's
 * new note a tap away. System back returns to the notes.
 */
@Suppress("UNUSED_PARAMETER")
@Composable
fun NewNoteStubScreen(
    folderId: String?,
    checklist: Boolean,
    navigator: ShellNavigator,
) {
    ComingSoonScreen(
        title = stringResource(Res.string.notes_new_note_title),
        icon = Res.drawable.ic_notebook_pen,
        webPath = "/notes/new",
    )
}
