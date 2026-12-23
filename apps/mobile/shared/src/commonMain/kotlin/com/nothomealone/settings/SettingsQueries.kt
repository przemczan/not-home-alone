package com.nothomealone.settings

/** The QueryCache keys of the member's own settings, under [ROOT]. */
object SettingsQueries {
    const val ROOT = "settings"

    /** The notification settings (design 5.2): quiet hours and the types the member may receive now. */
    const val NOTIFICATIONS = "$ROOT/notifications"

    /** The member's sessions (design 5.6); no live event says they changed, so pull to refresh reloads them. */
    const val SESSIONS = "$ROOT/sessions"

    /** The member's sign-in methods (design 13.1), in memory only; each write invalidates them. */
    const val SIGN_IN_METHODS = "$ROOT/sign-in-methods"

    /** The SSO providers the instance offers to link (13.4). */
    const val SSO_PROVIDERS = "$ROOT/sso-providers"

    /** Settings › Backups; no live event says it changed, so pull to refresh and coming back reload it. */
    const val BACKUPS = "$ROOT/backups"

    /** Settings › Updates' overview, reloaded like [BACKUPS]; a run in progress is polled apart. */
    const val UPDATES = "$ROOT/updates"

    /** Whether beta versions count as releases, reloaded with [UPDATES]. */
    const val INCLUDE_BETAS = "$UPDATES/include-betas"
}
