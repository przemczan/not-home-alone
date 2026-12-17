package com.nothomealone.notes

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.NoteUiState
import com.nothomealone.notes.ui.NotesListUiState
import kotlin.time.Instant

/** The notes the tests show, as on design 8.1, seen by Anna (`m1`), a Parent. */
object NotesStates {
    /** When the screens are drawn: the notes were saved earlier the same day, or before. */
    val NOW: Instant = Instant.parse("2026-12-16T12:00:00Z")
    val LOADED_AT: Instant = Instant.parse("2026-12-16T11:59:00Z")

    /** Anna with edit, a Parent. */
    val owner = NotesPermissions(memberId = "m1", role = MemberRole.Parent, permission = ModulePermission.Edit)

    /** Tomek with edit, a Child: he deletes only his own notes. */
    val child = NotesPermissions(memberId = "m2", role = MemberRole.Child, permission = ModulePermission.Edit)

    /** Ola with view only. */
    val viewer = NotesPermissions(memberId = "m3", role = MemberRole.Child, permission = ModulePermission.View)

    val members =
        listOf(
            Member("m1", "Anna Nowak", "teal", avatarUrl = null, state = MemberState.Active),
            Member("m2", "Tomek Nowak", "orange", avatarUrl = null, state = MemberState.Active),
            Member("m3", "Ola Nowak", "violet", avatarUrl = null, state = MemberState.Active),
        )

    fun summary(
        id: String,
        title: String,
        preview: String = "",
        ownerId: String = "m1",
        shared: Boolean = true,
        colour: NoteColour? = null,
        folderId: String? = null,
        pinned: Boolean = false,
        archived: Boolean = false,
        checklistCount: Int = 0,
        checklistTickedCount: Int = 0,
        updatedAt: Instant = Instant.parse("2026-12-16T09:30:00Z"),
        updatedBy: String = ownerId,
    ) = NoteSummary(
        id = id,
        ownerId = ownerId,
        title = title,
        shared = shared,
        updatedAt = updatedAt,
        updatedBy = updatedBy,
        colour = colour,
        folderId = folderId,
        pinned = pinned,
        archived = archived,
        preview = preview,
        checklistCount = checklistCount,
        checklistTickedCount = checklistTickedCount,
    )

    fun note(
        id: String = "n1",
        title: String = "Wi-Fi and alarm codes",
        ownerId: String = "m1",
        shared: Boolean = true,
        text: String = "**Wi-Fi**: Nowakowie-5G",
    ) = Note(
        id = id,
        ownerId = ownerId,
        title = title,
        shared = shared,
        updatedAt = Instant.parse("2026-12-16T09:30:00Z"),
        updatedBy = ownerId,
        colour = null,
        folderId = null,
        pinned = false,
        archived = false,
        version = 3,
        text = text,
    )

    val folders =
        listOf(
            NoteFolder("f1", "Home", NoteColour.Teal, noteCount = 3),
            NoteFolder("f2", "School", NoteColour.Blue, noteCount = 2),
            NoteFolder("f3", "Recipes", NoteColour.Orange, noteCount = 4),
        )

    // In the server's order: the pinned ones come first on screen.
    val notes =
        listOf(
            summary(
                "n1",
                "Wi-Fi and alarm codes",
                preview = "**Wi-Fi**: Nowakowie-5G, the alarm code is on the fridge",
                colour = NoteColour.Yellow,
                folderId = "f1",
                pinned = true,
            ),
            summary(
                "n2",
                "Christmas presents",
                preview = "- [x] Lego for Tomek\n- [ ] Scarf for Grandma",
                shared = false,
                colour = NoteColour.Red,
                pinned = true,
                checklistCount = 8,
                checklistTickedCount = 3,
            ),
            summary(
                "n3",
                "Parent-teacher meeting",
                preview = "# Thursday\nAsk about the *maths* homework",
                folderId = "f2",
                ownerId = "m2",
                updatedAt = Instant.parse("2026-12-15T17:10:00Z"),
            ),
            summary(
                "n4",
                "Pierogi",
                preview = "Dough: 500 g flour, 250 ml warm water. See [the video](https://example.com).",
                colour = NoteColour.Green,
                folderId = "f3",
                ownerId = "m3",
                checklistCount = 5,
                checklistTickedCount = 5,
                updatedAt = Instant.parse("2026-12-12T08:00:00Z"),
            ),
            summary("n5", "", preview = "Call the plumber on Monday", shared = false),
        )

    fun listState(
        notes: List<NoteSummary> = this.notes,
        permissions: NotesPermissions = owner,
        folders: List<NoteFolder> = this.folders,
    ) = NotesListUiState(
        notes = LoadState.Content(notes, LOADED_AT),
        folders = LoadState.Content(folders, LOADED_AT),
        members = members,
        permissions = permissions,
    )

    fun noteState(
        note: Note = note(),
        permissions: NotesPermissions = owner,
    ) = NoteUiState(
        note = LoadState.Content(note, LOADED_AT),
        folders = folders,
        permissions = permissions,
    )
}
