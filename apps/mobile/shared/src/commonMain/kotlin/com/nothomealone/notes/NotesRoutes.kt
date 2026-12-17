package com.nothomealone.notes

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.NewNoteStubScreen
import com.nothomealone.notes.ui.NoteScreen
import com.nothomealone.notes.ui.NotesPlaceScreen
import com.nothomealone.notes.ui.NotesScreen
import com.nothomealone.shell.ShellNavigator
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
 * A new note, in [folderId] when made from a folder, a checklist when [checklist]; the editor's Task gives it
 * its screen (design 8.3).
 */
@Serializable
data class NewNoteRoute(
    val folderId: String? = null,
    val checklist: Boolean = false,
)

/** Adds the notes' screens to the shell's graph, their root among them. */
fun NavGraphBuilder.notesGraph(navigator: ShellNavigator) {
    composable<NotesRoute> { NotesScreen(navigator = navigator) }
    composable<NoteFolderRoute> { entry ->
        NotesPlaceScreen(place = NotesPlace.Folder(entry.toRoute<NoteFolderRoute>().folderId), navigator = navigator)
    }
    composable<NoFolderRoute> { NotesPlaceScreen(place = NotesPlace.NoFolder, navigator = navigator) }
    composable<NotesArchiveRoute> { NotesPlaceScreen(place = NotesPlace.Archive, navigator = navigator) }
    composable<NoteRoute> { entry -> NoteScreen(noteId = entry.toRoute<NoteRoute>().noteId, navigator = navigator) }
    composable<NewNoteRoute> { entry ->
        val route = entry.toRoute<NewNoteRoute>()
        NewNoteStubScreen(folderId = route.folderId, checklist = route.checklist, navigator = navigator)
    }
}
