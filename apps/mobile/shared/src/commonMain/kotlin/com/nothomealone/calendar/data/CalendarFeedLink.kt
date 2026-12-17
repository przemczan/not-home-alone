package com.nothomealone.calendar.data

import kotlin.time.Instant

/** The member's own phone calendar link as later reads give it: never its secret (calendar decision 0013). */
data class CalendarFeedLink(
    /** Only the events the member takes part in, and every profile birthday. */
    val onlyTakingPart: Boolean,
    val createdAt: Instant,
    /** When a calendar last fetched it, to the nearest 5 minutes; null if never. */
    val lastFetchedAt: Instant?,
)

/** A link just made: the one time its address, with the secret, is given. Never kept past its sheet. */
data class MadeCalendarFeedLink(
    val url: String,
    /** The same address as `webcal://`, which opens the phone's calendar to add it. */
    val webcalUrl: String,
    val onlyTakingPart: Boolean,
    val createdAt: Instant,
)
