package com.nothomealone.location.phone

/**
 * What iOS needs to wake the app once a resting phone leaves. Only with all of it may the phone say it is silent at
 * rest: one that can't be woken would hide that it left (docs/mobile-app/decisions/0038).
 */
data class WakeUpConditions(
    val always: Boolean,
    val precise: Boolean,
    val backgroundRefresh: Boolean,
    /** Whether iOS watches both the place where the phone rests and significant location changes. */
    val watched: Boolean,
) {
    val met: Boolean
        get() = always && precise && backgroundRefresh && watched
}
