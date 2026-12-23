package com.nothomealone.modules

import androidx.compose.runtime.Composable

/**
 * One member on a map that a module offers other modules' screens of a person, such as Location's for a member's page
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md). The shell routes it to them
 * ([com.nothomealone.shell.membermap.rememberMemberMapRoute]), so the screen's module never names the one offering it.
 */
interface MemberMapSlot {
    /** The member's permission on the offering module it needs; below it, no screen is offered it. */
    val needs: ModulePermission

    /** The route of the screen that shows [memberId] on the map; null for someone the member isn't shown there. */
    @Composable
    fun routeOf(memberId: String): Any?
}
