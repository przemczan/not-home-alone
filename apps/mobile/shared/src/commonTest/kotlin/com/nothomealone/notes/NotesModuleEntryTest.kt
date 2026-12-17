package com.nothomealone.notes

import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.notes.data.NotesQueries
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class NotesModuleEntryTest {
    private val everyKey = setOf(NotesQueries.NOTES, NotesQueries.FOLDERS, NotesQueries.NOTE)
    private val lists = setOf(NotesQueries.NOTES, NotesQueries.FOLDERS)
    private val checklistAndHistory = setOf(NotesQueries.CHECKLIST, NotesQueries.VERSIONS)
    private val itemChanges = setOf(NotesQueries.NOTES) + checklistAndHistory

    /** The Plan's table: what each live event loads again. */
    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "notes.note-created" to everyKey,
                "notes.note-shown" to everyKey,
                "notes.note-hidden" to everyKey,
                "notes.note-deleted" to everyKey,
                "notes.note-recoloured" to everyKey,
                "notes.note-filed" to everyKey,
                // Never the open note itself: the editor reloads it only with no changes waiting.
                "notes.note-saved" to lists + checklistAndHistory,
                "notes.folder-saved" to lists,
                "notes.folder-deleted" to lists,
                "notes.checklist-item-added" to itemChanges,
                "notes.checklist-item-changed" to itemChanges,
                "notes.checklist-item-ticked" to itemChanges,
                "notes.checklist-item-unticked" to itemChanges,
                "notes.checklist-item-moved" to itemChanges,
                "notes.checklist-item-deleted" to itemChanges,
                LiveProtocol.MODULE_SWITCHED to setOf(NotesQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(NotesQueries.ROOT),
            )

        assertEquals(table, NotesModuleEntry.invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = NotesModuleEntry.liveEvents

        assertEquals(15, events.size)
        assertTrue(events.all { it.startsWith("notes.") })
        LiveProtocol.platformEvents.forEach { assertTrue(it !in events, it) }
    }

    @Test
    fun aNotesLinkOpensTheNote() {
        assertEquals(NoteRoute("n1"), route("/notes/n1"))
    }

    @Test
    fun anyOtherNotesLinkOpensTheNotes() {
        listOf("/notes", "/notes/new", "/notes/n1/history", "/notes/folders/f1").forEach { assertNull(route(it), it) }
    }

    private fun route(path: String): Any? = NotesModuleEntry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
