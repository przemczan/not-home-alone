package com.nothomealone.settings.sessions

import kotlin.time.Instant

/** A device the member is signed in on (design 5.6): a browser, or the app on a phone. */
data class OwnSession(
    val id: String,
    /** This phone's own session, which has no "End session". */
    val current: Boolean,
    /** The app's session, by bearer token, rather than a browser's. */
    val app: Boolean,
    val sharedDevice: Boolean,
    val userAgent: String?,
    val ip: String?,
    val signedInAt: Instant,
    val lastUsedAt: Instant,
)
