package com.nothomealone.calendar.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.modules.ModulePermission
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The web's event-rules.test.ts, on [CalendarPermissions]. */
class CalendarPermissionsTest {
    private fun viewer(
        role: MemberRole = MemberRole.Child,
        isAdmin: Boolean = false,
        permission: ModulePermission? = ModulePermission.View,
    ) = CalendarPermissions(memberId = ME, role = role, isAdmin = isAdmin, permission = permission)

    private val edit = ModulePermission.Edit

    @Test
    fun makingAndChangingNeedsEdit() {
        assertTrue(viewer(permission = edit).mayEdit)
        assertFalse(viewer().mayEdit)
        assertFalse(CalendarPermissions.None.mayEdit)
    }

    @Test
    fun deletingIsForTheOwnerAParentOrAnAdminWithEdit() {
        assertTrue(viewer(permission = edit).mayDelete(ME))
        assertTrue(viewer(permission = edit, role = MemberRole.Parent).mayDelete(OTHER))
        assertTrue(viewer(permission = edit, isAdmin = true).mayDelete(OTHER))
        assertFalse(viewer(permission = edit).mayDelete(OTHER))
        assertFalse(viewer(role = MemberRole.Parent).mayDelete(OTHER))
        assertFalse(viewer().mayDelete(ME))
    }

    @Test
    fun sharingIsForTheOwnerOfAPrivateEventWithEdit() {
        assertTrue(viewer(permission = edit).mayShare(ME, private = true))
        assertFalse(viewer(permission = edit).mayShare(ME, private = false))
        assertFalse(viewer().mayShare(ME, private = true))
        assertFalse(viewer(permission = edit, role = MemberRole.Parent).mayShare(OTHER, private = true))
    }

    @Test
    fun deletingACommentIsForItsAuthorAParentOrAnAdminWhateverTheirPermission() {
        assertTrue(viewer().mayDeleteComment(ME))
        assertTrue(viewer(role = MemberRole.Parent).mayDeleteComment(OTHER))
        assertTrue(viewer(isAdmin = true).mayDeleteComment(OTHER))
        assertFalse(viewer(permission = edit).mayDeleteComment(OTHER))
        assertFalse(CalendarPermissions.None.mayDeleteComment(OTHER))
    }

    private fun calendar(
        owner: String,
        private: Boolean = false,
        ownerLeft: Boolean = false,
    ) = outsideCalendar(private = private, owner = OutsideCalendarOwner(owner, "Someone", ownerLeft))

    @Test
    fun anOutsideCalendarIsChangedWithEditAndItsLinkIsItsOwners() {
        val editor = viewer(permission = edit)
        assertTrue(editor.mayChange(calendar(OTHER)))
        assertFalse(editor.mayReplaceLink(calendar(OTHER)))
        assertFalse(editor.mayRemove(calendar(OTHER)))

        val parent = viewer(permission = edit, role = MemberRole.Parent)
        assertTrue(parent.mayRemove(calendar(OTHER)))
        assertFalse(parent.mayReplaceLink(calendar(OTHER)))
        assertTrue(parent.mayReplaceLink(calendar(OTHER, ownerLeft = true)))
        assertTrue(viewer(permission = edit, isAdmin = true).mayReplaceLink(calendar(OTHER, ownerLeft = true)))
        assertFalse(editor.mayReplaceLink(calendar(OTHER, ownerLeft = true)))
        // A private one is its owner's alone.
        assertFalse(parent.mayChange(calendar(OTHER, private = true)) || parent.mayRemove(calendar(OTHER, private = true)))
    }

    @Test
    fun theOwnerOfAnOutsideCalendarMayDoEverythingWithEditAndNothingWithView() {
        val mine = calendar(ME, private = true)
        val changes =
            listOf(
                CalendarPermissions::mayChange,
                CalendarPermissions::mayReplaceLink,
                { who: CalendarPermissions, calendar: OutsideCalendar -> who.mayRemove(calendar) },
                { who: CalendarPermissions, calendar: OutsideCalendar -> who.mayShare(calendar) },
            )

        assertTrue(changes.all { it(viewer(permission = edit), mine) })
        assertTrue(changes.none { it(viewer(role = MemberRole.Parent), mine) })
        assertFalse(viewer(permission = edit).mayShare(calendar(ME)))
    }

    private companion object {
        const val ME = "me"
        const val OTHER = "other"
    }
}
