package com.nothomealone.notes.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * What the member may do with notes (docs/notes/spec.md, decisions 0001 and 0005), as the web works it out
 * (use-can-edit.ts and useCanDelete), since no route answers per-note flags. Without edit the screens hide
 * what changes a note; pinning, filing and archiving are the member's own, so view is enough for them. The
 * server refuses anything else either way.
 */
data class NotesPermissions(
    /** The signed-in member; null while signed out. */
    val memberId: String?,
    val role: MemberRole?,
    /** The member's permission on notes; null until loaded or while notes are off. */
    val permission: ModulePermission?,
) {
    /** May make and change notes: New note, New checklist and the editor. */
    val canEdit: Boolean get() = permission == ModulePermission.Edit

    /** May give a note a colour, which is the same for everyone. */
    val canRecolour: Boolean get() = canEdit

    /** May share the note or make it private again: its owner, with edit. */
    fun canShare(ownerId: String): Boolean = canEdit && memberId != null && ownerId == memberId

    /** May delete the note: its owner, or a Parent once it is shared, with edit. An admin is always a Parent. */
    fun canDelete(
        ownerId: String,
        shared: Boolean,
    ): Boolean = canEdit && memberId != null && (ownerId == memberId || (shared && role == MemberRole.Parent))

    /**
     * May restore one of the note's versions (design 8.5): its owner while it is private, anyone with edit
     * once it is shared.
     */
    fun canRestore(
        ownerId: String,
        shared: Boolean,
    ): Boolean = canEdit && memberId != null && (shared || ownerId == memberId)

    fun canShare(note: NoteDetails): Boolean = canShare(note.ownerId)

    fun canRestore(note: NoteDetails): Boolean = canRestore(note.ownerId, note.shared)

    fun canDelete(note: NoteDetails): Boolean = canDelete(note.ownerId, note.shared)

    companion object {
        /** Nothing allowed, until the session and the modules load. */
        val None: NotesPermissions = NotesPermissions(memberId = null, role = null, permission = null)
    }
}

/** The member's [NotesPermissions] from their session and their permission on notes. */
fun notesPermissionsOf(
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
): Flow<NotesPermissions> =
    combine(session, permission) { state, modulePermission ->
        val member = (state as? SessionState.SignedIn)?.member
        NotesPermissions(memberId = member?.id, role = member?.role, permission = modulePermission)
    }.distinctUntilChanged()
