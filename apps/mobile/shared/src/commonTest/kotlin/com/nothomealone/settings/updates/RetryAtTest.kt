package com.nothomealone.settings.updates

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import io.ktor.http.Headers
import io.ktor.http.headersOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Instant

class RetryAtTest {
    private val now = Instant.parse("2026-12-18T10:15:20Z")

    private fun rateLimited(headers: Headers) =
        ApiProblemException(ApiProblem(UpdateProblems.RATE_LIMITED, "Too many requests", 429), headers)

    @Test
    fun readsSecondsRoundedUpToTheMinute() {
        assertEquals(Instant.parse("2026-12-18T10:17:00Z"), retryAt(rateLimited(headersOf("Retry-After", "90")), now))
    }

    @Test
    fun keepsAWholeMinuteAsItIs() {
        assertEquals(Instant.parse("2026-12-18T10:16:00Z"), retryAt(rateLimited(headersOf("Retry-After", "40")), now))
    }

    @Test
    fun readsAnHttpDate() {
        assertEquals(
            Instant.parse("2026-12-18T11:01:00Z"),
            retryAt(rateLimited(headersOf("Retry-After", "Fri, 18 Dec 2026 11:00:30 GMT")), now),
        )
    }

    @Test
    fun hasNoTimeWithoutAHeaderThatReads() {
        assertNull(retryAt(rateLimited(Headers.Empty), now))
        assertNull(retryAt(rateLimited(headersOf("Retry-After", "soon")), now))
    }
}
