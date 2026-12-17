package com.nothomealone.notes.data

import com.nothomealone.notes.NotesStates
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Who may restore one of a note's versions (design 8.5): its owner while private, anyone with edit once shared. */
class NotesPermissionsRestoreTest {
    @Test
    fun theOwnerRestoresTheirPrivateNote() {
        assertTrue(NotesStates.owner.canRestore(NotesStates.note(ownerId = "m1", shared = false)))
    }

    @Test
    fun nobodyElseRestoresAPrivateNote() {
        // A private note is only ever shown to its owner; the rule holds even so.
        assertFalse(NotesStates.child.canRestore(NotesStates.note(ownerId = "m1", shared = false)))
    }

    @Test
    fun anyoneWithEditRestoresASharedNote() {
        assertTrue(NotesStates.child.canRestore(NotesStates.note(ownerId = "m1", shared = true)))
        assertTrue(NotesStates.owner.canRestore(NotesStates.note(ownerId = "m2", shared = true)))
    }

    @Test
    fun viewOnlyNeverRestores() {
        assertFalse(NotesStates.viewer.canRestore(NotesStates.note(ownerId = "m1", shared = true)))
        assertFalse(NotesStates.viewer.canRestore(NotesStates.note(ownerId = "m3", shared = false)))
        assertFalse(NotesPermissions.None.canRestore(NotesStates.note(ownerId = "m1", shared = true)))
    }
}
