package com.nothomealone.ui.theme

/** The theme the user picks in Settings, for this device only (docs/mobile-app/decisions/0019). */
enum class ThemeMode {
    /** Follows the system's dark theme setting, and switches with it. */
    Auto,
    Light,
    Dark,
    ;

    /** Whether this mode draws the dark theme while the system's own setting is [systemIsDark]. */
    fun isDark(systemIsDark: Boolean): Boolean =
        when (this) {
            Auto -> systemIsDark
            Light -> false
            Dark -> true
        }
}
