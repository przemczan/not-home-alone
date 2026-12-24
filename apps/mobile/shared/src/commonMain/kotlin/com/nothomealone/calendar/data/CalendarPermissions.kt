package com.nothomealone.calendar.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * Who looks at the calendar, as the server's rules read them (docs/calendar/spec.md › Who may do what), as the
 * web's event-rules.ts works them out. Private events need no rule here: the server shows one to its owner
 * alone. The server refuses anything else either way.
 */
data class CalendarPermissions(
    /** The signed-in member; null while signed out. */
    val memberId: String?,
    val role: MemberRole?,
    val isAdmin: Boolean,
    /** The member's permission on the calendar; null until loaded or while the calendar is off. */
    val permission: ModulePermission?,
) {
    /** Making and changing an event, choosing who takes part included, needs edit. */
    val mayEdit: Boolean get() = permission == ModulePermission.Edit

    private val isParentOrAdmin: Boolean get() = role == MemberRole.Parent || isAdmin

    /** Deleting needs edit, and to be the event's owner, a Parent or an admin. */
    fun mayDelete(ownerId: String): Boolean = mayEdit && memberId != null && (ownerId == memberId || isParentOrAdmin)

    /** Only the owner of a private event shares it, and that needs edit. */
    fun mayShare(
        ownerId: String,
        private: Boolean,
    ): Boolean = private && mayEdit && memberId != null && ownerId == memberId

    /** Deleting a comment is for its author, a Parent or an admin; anyone who sees the event comments. */
    fun mayDeleteComment(authorId: String): Boolean = memberId != null && (authorId == memberId || isParentOrAdmin)

    fun mayDelete(event: CalendarEvent): Boolean = mayDelete(event.ownerId)

    fun mayShare(event: CalendarEvent): Boolean = mayShare(event.ownerId, event.private)

    /*
     * Outside calendars (docs/calendar/spec.md#outside-calendars). Adding one needs [mayEdit]; hiding one for oneself
     * needs only to see it. Every other change needs edit, and a private one is its owner's alone.
     */

    /** Changing its name or colour, and refreshing it now. */
    fun mayChange(calendar: OutsideCalendar): Boolean = mayEdit && (!calendar.private || owns(calendar))

    /** Replacing its link: its owner's, or a Parent's or an admin's once the owner has left the family. */
    fun mayReplaceLink(calendar: OutsideCalendar): Boolean =
        mayEdit && (owns(calendar) || (!calendar.private && calendar.owner.removed && isParentOrAdmin))

    fun mayRemove(calendar: OutsideCalendar): Boolean = mayEdit && (owns(calendar) || (!calendar.private && isParentOrAdmin))

    fun mayShare(calendar: OutsideCalendar): Boolean = mayEdit && calendar.private && owns(calendar)

    private fun owns(calendar: OutsideCalendar): Boolean = memberId != null && calendar.owner.memberId == memberId

    companion object {
        /** Nothing allowed, until the session and the modules load. */
        val None: CalendarPermissions = CalendarPermissions(memberId = null, role = null, isAdmin = false, permission = null)
    }
}

/** The member's [CalendarPermissions] from their session and their permission on the calendar. */
fun calendarPermissionsOf(
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
): Flow<CalendarPermissions> =
    combine(session, permission) { state, modulePermission ->
        val member = (state as? SessionState.SignedIn)?.member
        CalendarPermissions(
            memberId = member?.id,
            role = member?.role,
            isAdmin = member?.isAdmin ?: false,
            permission = modulePermission,
        )
    }.distinctUntilChanged()
