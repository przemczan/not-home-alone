package com.nothomealone.data.api

import io.ktor.http.HttpHeaders
import io.ktor.http.fromHttpToGmtDate
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/**
 * When a [ProblemTypes.RATE_LIMITED] request may be sent again, by its `Retry-After` header (seconds, or an HTTP
 * date), rounded up to the minute as the web shows it; null without a header that reads, when the screen says so
 * without a time.
 */
fun retryAt(
    problem: ApiProblemException,
    now: Instant = Clock.System.now(),
): Instant? {
    val value = problem.headers[HttpHeaders.RetryAfter]?.trim()
    if (value.isNullOrEmpty()) return null
    val at =
        if (value.all { it.isDigit() }) {
            value.toLongOrNull()?.let { now + it.seconds } ?: return null
        } else {
            runCatching { Instant.fromEpochMilliseconds(value.fromHttpToGmtDate().timestamp) }.getOrNull() ?: return null
        }
    val minute = 1.minutes.inWholeMilliseconds
    val millis = at.toEpochMilliseconds()
    return Instant.fromEpochMilliseconds((millis + minute - 1).floorDiv(minute) * minute)
}
