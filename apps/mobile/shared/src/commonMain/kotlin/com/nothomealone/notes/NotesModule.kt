package com.nothomealone.notes

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodayAdding
import com.nothomealone.notes.data.ApiNotesRepository
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesQueries
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.data.notesPermissionsOf
import com.nothomealone.notes.ui.CarriedNotices
import com.nothomealone.notes.ui.NewNoteViewModel
import com.nothomealone.notes.ui.NoteViewModel
import com.nothomealone.notes.ui.NotesListViewModel
import com.nothomealone.notes.ui.history.NoteHistoryViewModel
import com.nothomealone.notes.ui.history.NoteVersionViewModel
import com.nothomealone.notes.ui.today.NotesTodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_name
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.flow.Flow
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module

/** Notes' live event types (packages/contracts/src/notes/events.ts). */
object NotesEvents {
    const val NOTE_CREATED = "notes.note-created"
    const val NOTE_SAVED = "notes.note-saved"
    const val NOTE_SHOWN = "notes.note-shown"
    const val NOTE_HIDDEN = "notes.note-hidden"
    const val NOTE_DELETED = "notes.note-deleted"
    const val NOTE_RECOLOURED = "notes.note-recoloured"
    const val NOTE_FILED = "notes.note-filed"
    const val FOLDER_SAVED = "notes.folder-saved"
    const val FOLDER_DELETED = "notes.folder-deleted"
    const val CHECKLIST_ITEM_ADDED = "notes.checklist-item-added"
    const val CHECKLIST_ITEM_CHANGED = "notes.checklist-item-changed"
    const val CHECKLIST_ITEM_TICKED = "notes.checklist-item-ticked"
    const val CHECKLIST_ITEM_UNTICKED = "notes.checklist-item-unticked"
    const val CHECKLIST_ITEM_MOVED = "notes.checklist-item-moved"
    const val CHECKLIST_ITEM_DELETED = "notes.checklist-item-deleted"
}

/**
 * Notes in the shell: their More row, their screens, and what each live event loads again, as
 * the web's notes-surface.tsx maps them. The app's invalidations are by event type, not by note, so an
 * event about a note loads again every note's key a screen shows; one nobody shows loads when next shown.
 * `note-hidden` and `note-deleted` also reach an open note through the LiveEventStream, which then says why
 * it went.
 */
object NotesModuleEntry : ModuleEntry {
    override val key: String = ModuleKeys.NOTES

    override val tab: ModuleTab = ModuleTab(Res.string.notes_name, Res.drawable.ic_notebook_pen, TabPlace.More, order = 2)

    override val rootRoute: Any = NotesRoute

    override val todayAdding: TodayAdding = NotesTodayAdding

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = notesGraph(navigator)

    override val invalidations: Map<String, Set<String>> =
        listOf(
            NotesEvents.NOTE_CREATED,
            NotesEvents.NOTE_SHOWN,
            NotesEvents.NOTE_HIDDEN,
            NotesEvents.NOTE_DELETED,
            NotesEvents.NOTE_RECOLOURED,
            NotesEvents.NOTE_FILED,
        ).associateWith { setOf(NotesQueries.NOTES, NotesQueries.FOLDERS, NotesQueries.NOTE) } +
            // The open note's text loads again in the editor's own way, never under the member's hands, and a
            // note opened again loads anew ([com.nothomealone.notes.ui.NoteViewModel]); a restore sends it too,
            // replacing the checklist.
            mapOf(
                NotesEvents.NOTE_SAVED to
                    setOf(NotesQueries.NOTES, NotesQueries.FOLDERS, NotesQueries.CHECKLIST, NotesQueries.VERSIONS),
            ) +
            listOf(NotesEvents.FOLDER_SAVED, NotesEvents.FOLDER_DELETED).associateWith {
                setOf(NotesQueries.FOLDERS, NotesQueries.NOTES)
            } +
            // The cards count the checklist's items; a version holds them.
            listOf(
                NotesEvents.CHECKLIST_ITEM_ADDED,
                NotesEvents.CHECKLIST_ITEM_CHANGED,
                NotesEvents.CHECKLIST_ITEM_TICKED,
                NotesEvents.CHECKLIST_ITEM_UNTICKED,
                NotesEvents.CHECKLIST_ITEM_MOVED,
                NotesEvents.CHECKLIST_ITEM_DELETED,
            ).associateWith { setOf(NotesQueries.NOTES, NotesQueries.CHECKLIST, NotesQueries.VERSIONS) } +
            mapOf(
                LiveProtocol.MODULE_SWITCHED to setOf(NotesQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(NotesQueries.ROOT),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /** `/notes/<id>` opens the note; `/notes`, a new note's page and a note's history open the notes. */
    override fun routeForLink(link: AppLink): Any? =
        link
            .segmentsAfter(webPath)
            .singleOrNull()
            ?.takeIf { it != NEW_NOTE_PATH }
            ?.let(::NoteRoute)

    private const val NEW_NOTE_PATH = "new"
}

val notesModule: Module =
    module {
        single { NotesModuleEntry } bind ModuleEntry::class
        single<NotesRepository> { ApiNotesRepository(get(), get()) }
        single { CarriedNotices() }
        // The list and a folder, No folder or the Archive, by the route's place.
        viewModel { params -> NotesListViewModel(params.get(), get(), get(), notesPermissions()) }
        // One note, by the route's id.
        viewModel { params -> NoteViewModel(params.get(), get(), get(), get(), notesPermissions(), get(), get()) }
        // A new note's draft, by its route and "Checklist" in the member's language.
        viewModel { params -> NewNoteViewModel(params.get(), params.get(), get()) }
        // A note's history, by the note's id.
        viewModel { params -> NoteHistoryViewModel(params.get(), get(), get(), notesPermissions()) }
        // One version, by the route's ids.
        viewModel { (noteId: String, versionId: String) ->
            NoteVersionViewModel(noteId, versionId, get(), get(), notesPermissions(), get())
        }
    }

private fun Scope.notesPermissions(): Flow<NotesPermissions> =
    notesPermissionsOf(get<AuthRepository>().session, get<EnabledModules>().permissionOnceKnown(ModuleKeys.NOTES))
