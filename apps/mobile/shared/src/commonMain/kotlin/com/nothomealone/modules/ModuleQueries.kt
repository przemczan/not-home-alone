package com.nothomealone.modules

/**
 * The QueryCache keys of the modules themselves. A module's own data sits under its module key, such as
 * `shopping-list/lists`, so a switch or a permission change on it invalidates all of it at once.
 */
object ModuleQueries {
    /** The modules that are on for the member, with their permission, which the shell shows. */
    const val ENABLED = "modules"

    /** The modules the member picked for their bar. */
    const val BAR = "bar"
}
