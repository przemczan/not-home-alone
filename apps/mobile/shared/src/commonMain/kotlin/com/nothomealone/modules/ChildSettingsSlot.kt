package com.nothomealone.modules

import androidx.compose.runtime.Composable

/**
 * What a Parent sets for a Child in a module, that it offers the Child's page, such as Location's
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md). The shell routes it there
 * ([com.nothomealone.shell.childsettings.rememberChildSettings]), so the page never names the module offering it.
 */
interface ChildSettingsSlot {
    /** The Parent's permission on the offering module it needs; below it, the page isn't offered it. */
    val needs: ModulePermission

    /** The settings of [childId], called [name]. */
    @Composable
    fun settingsOf(
        childId: String,
        name: String,
    ): ChildSettings
}

/** A module's section of a Child's page: its [rows] under their own title, none while there is nothing to set. */
class ChildSettings(
    /** Pull to refresh on the page. */
    val refresh: suspend () -> Unit,
    val rows: @Composable () -> Unit,
)
