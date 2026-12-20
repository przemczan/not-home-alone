package com.nothomealone.appupdate

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AppVersionTest {
    @Test
    fun aVersionIsReadWithItsPreRelease() {
        assertEquals(AppVersion(1, 2, 3), AppVersion.parse("1.2.3"))
        assertEquals(AppVersion(0, 10, 0, "beta.1"), AppVersion.parse("0.10.0-beta.1"))
        assertEquals("0.10.0-beta.1", AppVersion.parse("0.10.0-beta.1").toString())
        // Build metadata is left out, as semver ignores it.
        assertEquals(AppVersion(1, 2, 3), AppVersion.parse("1.2.3+build.7"))
    }

    @Test
    fun textThatIsNoVersionReadsAsNone() {
        listOf("", "1.2", "1.2.3.4", "v1.2.3", "01.2.3", "1.02.3", "1.2.3-", "1.2.3-beta_1", "one.two.three", "99999999999.0.0")
            .forEach { assertNull(AppVersion.parse(it), "\"$it\" is no version") }
    }

    @Test
    fun versionsOrderAsSemverOrdersThem() {
        // semver.org's own example, then numbers that compare as numbers, not as text.
        val ordered =
            listOf(
                "1.0.0-alpha",
                "1.0.0-alpha.1",
                "1.0.0-alpha.beta",
                "1.0.0-beta",
                "1.0.0-beta.2",
                "1.0.0-beta.11",
                "1.0.0-rc.1",
                "1.0.0",
                "1.0.1",
                "1.9.0",
                "1.10.0",
                "2.0.0",
            ).map { checkNotNull(AppVersion.parse(it)) }

        assertEquals(ordered, ordered.reversed().sorted())
        assertEquals(ordered, ordered.shuffled().sorted())
    }

    @Test
    fun aPreReleaseComesBeforeItsRelease() {
        assertTrue(AppVersion(1, 0, 0, "rc.1") < AppVersion(1, 0, 0))
        assertTrue(AppVersion(1, 0, 0, "rc.1") > AppVersion(0, 9, 9))
        assertEquals(0, AppVersion.parse("1.0.0+a")!!.compareTo(AppVersion.parse("1.0.0+b")!!))
    }

    @Test
    fun bothTagFormsNameTheAppVersion() {
        assertEquals(AppVersion(0, 3, 0), appVersionOfTag("web-1.4.2_mobile-0.3.0"))
        assertEquals(AppVersion(0, 3, 0, "beta.2"), appVersionOfTag("web-1.5.0-beta.1_mobile-0.3.0-beta.2"))
        assertEquals(AppVersion(0, 2, 0), appVersionOfTag("mobile-v0.2.0"))
    }

    @Test
    fun tagsThatNameNoAppVersionAreNone() {
        listOf("web-v1.4.2", "v1.4.2", "mobile-0.2.0", "web-1.4.2_mobile-latest", "web-1.4.2", "mobile-v", "nightly", "")
            .forEach { assertNull(appVersionOfTag(it), "\"$it\" names no app version") }
    }

    @Test
    fun theApkIsNamedAfterItsVersion() {
        assertEquals("nothomealone-0.3.0.apk", apkName(AppVersion(0, 3, 0)))
        assertEquals("nothomealone-0.3.0-beta.1.apk", apkName(AppVersion(0, 3, 0, "beta.1")))
    }
}
