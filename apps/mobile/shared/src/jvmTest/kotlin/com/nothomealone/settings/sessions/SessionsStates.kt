package com.nothomealone.settings.sessions

import com.nothomealone.data.cache.LoadState
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** Anna's sessions, as on the design's Sessions screen, seen on 16 December 2026 at 11:00 in Warsaw. */
internal object SessionsStates {
    val now: Instant = Instant.parse("2026-12-16T10:00:00Z")
    val timeZone = TimeZone.of("Europe/Warsaw")

    val thisPhone =
        OwnSession(
            id = "6f1c2a8e-0000-4000-8000-000000000001",
            current = true,
            app = true,
            sharedDevice = false,
            userAgent = "NotHomeAlone/0.1.0 (Android 16; Pixel 8)",
            ip = "83.24.115.8",
            signedInAt = Instant.parse("2026-12-12T08:30:00Z"),
            lastUsedAt = now,
        )

    val laptop =
        OwnSession(
            id = "6f1c2a8e-0000-4000-8000-000000000002",
            current = false,
            app = false,
            sharedDevice = false,
            userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
            ip = "212.77.98.9",
            signedInAt = Instant.parse("2026-11-02T18:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-14T20:10:00Z"),
        )

    val tablet =
        OwnSession(
            id = "6f1c2a8e-0000-4000-8000-000000000003",
            current = false,
            app = true,
            sharedDevice = false,
            userAgent = "NotHomeAlone/0.1.0 (Android 15; Galaxy Tab S9)",
            ip = "83.24.115.9",
            signedInAt = Instant.parse("2026-10-20T07:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-13T17:02:00Z"),
        )

    /** A shared computer at the library, signed in on last year. */
    val library =
        OwnSession(
            id = "6f1c2a8e-0000-4000-8000-000000000004",
            current = false,
            app = false,
            sharedDevice = true,
            userAgent =
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
            ip = null,
            signedInAt = Instant.parse("2025-12-31T15:00:00Z"),
            lastUsedAt = Instant.parse("2025-12-31T15:40:00Z"),
        )

    /** In the screen's order: this phone first, then by last use. */
    val anna = listOf(thisPhone, laptop, tablet)

    fun loaded(sessions: List<OwnSession>) = SessionsUiState(sessions = LoadState.Content(sessions, now))
}
