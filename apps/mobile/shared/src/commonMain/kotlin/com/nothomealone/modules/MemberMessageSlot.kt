package com.nothomealone.modules

/**
 * A way to write to one member that a module offers other modules' screens of a person, such as chat's direct
 * messages for someone on Location's map (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md).
 * The shell routes it to them ([com.nothomealone.shell.membermessage.rememberMemberMessage]), so the screen's module
 * never names the one offering it.
 */
interface MemberMessageSlot {
    /** The member's permission on the offering module it needs; below it, no screen is offered it. */
    val needs: ModulePermission

    /** The route of the screen where the member writes to [memberId], made ready first; throws when it can't be. */
    suspend fun routeTo(memberId: String): Any
}
