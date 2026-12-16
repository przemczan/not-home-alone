package com.nothomealone.version

import io.ktor.http.headersOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

class ApiDeprecationTest {
    private val deprecated = Instant.parse("2026-12-01T00:00:00Z")
    private val sunset = Instant.parse("2027-06-30T23:59:59Z")

    @Test
    fun readsTheStructuredDateOfRfc9745() {
        assertEquals(Instant.fromEpochSeconds(1_688_169_599), parseHeaderDate("@1688169599"))
    }

    @Test
    fun readsAnHttpDate() {
        assertEquals(sunset, parseHeaderDate("Wed, 30 Jun 2027 23:59:59 GMT"))
    }

    @Test
    fun anUnreadableDateIsNone() {
        assertNull(parseHeaderDate("soon"))
        assertNull(parseHeaderDate("@soon"))
    }

    @Test
    fun readsDeprecationWithItsSunset() {
        assertEquals(
            DeprecationNotice(deprecatedAt = deprecated, sunset = sunset),
            parseDeprecationNotice("@${deprecated.epochSeconds}", "Wed, 30 Jun 2027 23:59:59 GMT"),
        )
    }

    @Test
    fun theOlderTrueIsDeprecatedWithNoDate() {
        assertEquals(DeprecationNotice(deprecatedAt = null, sunset = null), parseDeprecationNotice("true", null))
    }

    @Test
    fun noDeprecationHeaderIsNoNotice() {
        assertNull(parseDeprecationNotice(null, "Wed, 30 Jun 2027 23:59:59 GMT"))
        assertNull(parseDeprecationNotice("someday", null))
    }

    @Test
    fun onlyThisAppsApiVersionCounts() {
        val apiDeprecation = ApiDeprecation()
        val headers = headersOf("Deprecation", "@${deprecated.epochSeconds}")

        apiDeprecation.onResponse("/api/meta", headers)
        assertNull(apiDeprecation.notice.value)

        apiDeprecation.onResponse("/api/v1/modules", headers)
        assertEquals(DeprecationNotice(deprecated, null), apiDeprecation.notice.value)

        // An answer without the header, such as a download's, leaves it.
        apiDeprecation.onResponse("/api/v1/files/f1", headersOf())
        assertEquals(DeprecationNotice(deprecated, null), apiDeprecation.notice.value)
    }

    @Test
    fun noBannerUntilDeprecated() {
        assertNull(newerAppBanner(null, deprecated, "1.0.0", null))
        val notice = DeprecationNotice(deprecatedAt = deprecated, sunset = sunset)
        assertNull(newerAppBanner(notice, deprecated - 1.days, "1.0.0", null))
    }

    @Test
    fun theBannerCanBeHiddenForThisAppVersion() {
        val notice = DeprecationNotice(deprecatedAt = deprecated, sunset = sunset)
        val now = deprecated + 1.days
        assertEquals(NewerAppBanner.Available, newerAppBanner(notice, now, "1.0.0", hiddenForVersion = null))
        assertNull(newerAppBanner(notice, now, "1.0.0", hiddenForVersion = "1.0.0"))
        assertEquals(NewerAppBanner.Available, newerAppBanner(notice, now, "1.1.0", hiddenForVersion = "1.0.0"))
    }

    @Test
    fun within30DaysOfTheSunsetItComesBackAndCantBeHidden() {
        val notice = DeprecationNotice(deprecatedAt = deprecated, sunset = sunset)
        assertNull(newerAppBanner(notice, sunset - 30.days - 1.days, "1.0.0", hiddenForVersion = "1.0.0"))
        assertEquals(NewerAppBanner.UpdateBy(sunset), newerAppBanner(notice, sunset - 30.days, "1.0.0", hiddenForVersion = "1.0.0"))
        assertEquals(NewerAppBanner.UpdateBy(sunset), newerAppBanner(notice, sunset - 1.days, "1.0.0", hiddenForVersion = null))
    }
}
