package com.nothomealone.notes

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.NewNoteScreen
import com.nothomealone.notes.ui.NoteScreen
import com.nothomealone.notes.ui.NotesPlaceScreen
import com.nothomealone.notes.ui.NotesScreen
import com.nothomealone.notes.ui.history.NoteHistoryScreen
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import kotlinx.serialization.Serializable

/** Design 8.1, the notes, Notes' root, opened from More. */
@Serializable
data object NotesRoute

/** Design 8.2: one of the member's folders. */
@Serializable
data class NoteFolderRoute(
    val folderId: String,
)

/** Design 8.2 for No folder: the notes the member filed in none. */
@Serializable
data object NoFolderRoute

/** Design 8.2 for the Archive: the notes the member archived. */
@Serializable
data object NotesArchiveRoute

/** One note; its actions sheet (design 8.7) is not a route. */
@Serializable
data class NoteRoute(
    val noteId: String,
)

/**
 * A new note, filed in [folderId] once made from a folder, a checklist when [checklist] (design 8.3); [title] is
 * in its title already, as typed by the member.
 */
@Serializable
data class NewNoteRoute(
    val folderId: String? = null,
    val checklist: Boolean = false,
    val title: String? = null,
)

/** Design 8.5: a note's versions, pushed from its overflow. */
@Serializable
data class NoteHistoryRoute(
    val noteId: String,
)

/** Adds the notes' screens to the shell's graph, their root among them. */
fun NavGraphBuilder.notesGraph(navigator: ShellNavigator) {
    composable<NotesRoute> { UnmovedMainScreen { NotesScreen(navigator = navigator) } }
    composable<NoteFolderRoute> { entry ->
        NotesPlaceScreen(place = NotesPlace.Folder(entry.toRoute<NoteFolderRoute>().folderId), navigator = navigator)
    }
    composable<NoFolderRoute> { NotesPlaceScreen(place = NotesPlace.NoFolder, navigator = navigator) }
    composable<NotesArchiveRoute> { NotesPlaceScreen(place = NotesPlace.Archive, navigator = navigator) }
    composable<NoteRoute> { entry -> NoteScreen(noteId = entry.toRoute<NoteRoute>().noteId, navigator = navigator) }
    composable<NewNoteRoute> { entry -> NewNoteScreen(route = entry.toRoute<NewNoteRoute>(), navigator = navigator) }
    composable<NoteHistoryRoute> { entry ->
        NoteHistoryScreen(noteId = entry.toRoute<NoteHistoryRoute>().noteId, navigator = navigator)
    }
}
