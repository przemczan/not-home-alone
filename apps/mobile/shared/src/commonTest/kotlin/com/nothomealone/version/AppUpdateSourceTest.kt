package com.nothomealone.version

import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.IOS_BUILD_FLAVOR
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class AppUpdateSourceTest {
    private fun info(
        flavor: String,
        installer: String?,
    ): AppInfo = testAppInfo.copy(buildFlavor = flavor, installerPackage = installer)

    @Test
    fun thePlayFlavorUpdatesFromThePlayStore() {
        val info = info("play", "com.android.vending")

        assertEquals(AppUpdateSource.PlayStore, AppUpdateSource.of(info))
        assertEquals("https://play.google.com/store/apps/details?id=com.notnullsoft.nothomealone", info.updatePage())
    }

    @Test
    fun theFdroidFlavorInstalledByAnFdroidClientUpdatesFromFdroid() {
        for (client in listOf("org.fdroid.fdroid", "org.fdroid.basic", "com.looker.droidify", "com.machiav3lli.fdroid")) {
            val info = info("fdroid", client)

            assertEquals(AppUpdateSource.FDroid, AppUpdateSource.of(info), client)
            assertEquals("https://f-droid.org/packages/com.notnullsoft.nothomealone/", info.updatePage())
        }
    }

    @Test
    fun anApkInstalledByHandUpdatesFromTheDownloadPage() {
        for (installer in listOf(null, "com.google.android.packageinstaller")) {
            val info = info("fdroid", installer)

            assertEquals(AppUpdateSource.Download, AppUpdateSource.of(info))
            assertEquals("https://notnullsoft.pl/nothomealone/", info.updatePage())
        }
    }

    @Test
    fun theIosAppUpdatesFromTheSourceAndNeverWithinTheApp() {
        val info = info(IOS_BUILD_FLAVOR, installer = null)

        assertEquals(AppUpdateSource.Xcode, AppUpdateSource.of(info))
        assertFalse(info.updatesInApp())
        assertEquals("https://github.com/przemczan/not-home-alone", info.updatePage())
    }
}
