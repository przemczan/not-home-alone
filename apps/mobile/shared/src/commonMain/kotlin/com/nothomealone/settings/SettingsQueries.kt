package com.nothomealone.settings

/** The QueryCache keys of the member's own settings, under [ROOT]. */
object SettingsQueries {
    const val ROOT = "settings"

    /** The notification settings (design 5.2): quiet hours and the types the member may receive now. */
    const val NOTIFICATIONS = "$ROOT/notifications"

    /** The member's sessions (design 5.6); no live event says they changed, so pull to refresh reloads them. */
    const val SESSIONS = "$ROOT/sessions"
}
