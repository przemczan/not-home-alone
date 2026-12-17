package com.nothomealone.notes.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.modules.ModulePermission
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NotesPermissionsTest {
    private val parent = NotesPermissions(memberId = "m1", role = MemberRole.Parent, permission = ModulePermission.Edit)

    @Test
    fun theOwnerWithEditMayDoEverything() {
        assertTrue(parent.canEdit)
        assertTrue(parent.canRecolour)
        assertTrue(parent.canShare(ownerId = "m1"))
        assertTrue(parent.canDelete(ownerId = "m1", shared = false))
        assertTrue(parent.canDelete(ownerId = "m1", shared = true))
    }

    @Test
    fun aParentDeletesAnotherMembersSharedNoteButNeverSharesIt() {
        assertTrue(parent.canDelete(ownerId = "m2", shared = true))
        assertFalse(parent.canShare(ownerId = "m2"))
    }

    @Test
    fun aParentMayNotDeleteAnotherMembersPrivateNote() {
        assertFalse(parent.canDelete(ownerId = "m2", shared = false))
    }

    @Test
    fun aChildDeletesOnlyTheirOwnNotes() {
        val child = parent.copy(memberId = "m2", role = MemberRole.Child)

        assertTrue(child.canDelete(ownerId = "m2", shared = true))
        assertFalse(child.canDelete(ownerId = "m1", shared = true))
    }

    @Test
    fun viewOnlyMayChangeNothing() {
        val viewer = parent.copy(permission = ModulePermission.View)

        assertFalse(viewer.canEdit)
        assertFalse(viewer.canRecolour)
        assertFalse(viewer.canShare(ownerId = "m1"))
        assertFalse(viewer.canDelete(ownerId = "m1", shared = true))
    }

    @Test
    fun noPermissionYetMayChangeNothing() {
        listOf(parent.copy(permission = null), NotesPermissions.None).forEach { permissions ->
            assertFalse(permissions.canEdit)
            assertFalse(permissions.canRecolour)
            assertFalse(permissions.canShare(ownerId = "m1"))
            assertFalse(permissions.canDelete(ownerId = "m1", shared = true))
        }
    }
}
