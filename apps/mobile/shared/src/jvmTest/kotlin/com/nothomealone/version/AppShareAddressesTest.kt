package com.nothomealone.version

import com.nothomealone.appupdate.AppVersion
import com.nothomealone.appupdate.CHECKSUMS_NAME
import com.nothomealone.appupdate.CHECKSUMS_SIGNATURE_NAME
import com.nothomealone.appupdate.GitHubAppReleases
import com.nothomealone.appupdate.TestGitHub
import com.nothomealone.appupdate.apkName
import com.nothomealone.appupdate.gitHubRelease
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.IOS_BUILD_FLAVOR
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * GitHub answers on its own threads, so only the test of a GitHub that never answers runs in virtual time,
 * which would run out at once in the others.
 */
class AppShareAddressesTest {
    private val gitHub = TestGitHub()

    private suspend fun address(appInfo: AppInfo = testAppInfo): AppShareAddress =
        AppShareAddresses(appInfo, GitHubAppReleases(gitHub.client, appInfo.releaseRepository)).find()

    @Test
    fun aStoresInstallSharesItsStoresPageWithoutAskingGitHub() =
        runBlocking {
            assertEquals(
                AppShareAddress("https://play.google.com/store/apps/details?id=com.notnullsoft.nothomealone", AppSharePage.PlayStore),
                address(testAppInfo.copy(buildFlavor = "play")),
            )
            assertEquals(
                AppShareAddress("https://f-droid.org/packages/com.notnullsoft.nothomealone/", AppSharePage.FDroid),
                address(testAppInfo.copy(installerPackage = "org.fdroid.fdroid")),
            )
            assertEquals(emptyList(), gitHub.requested)
        }

    @Test
    fun theGitHubApkSharesTheNewestStableApkOverANewerBeta() =
        runBlocking {
            val beta = apkName(AppVersion(0, 5, 0, "beta.1"))
            gitHub.releases +=
                listOf(
                    gitHubRelease("v1.5.0-beta.1", files = listOf(beta, CHECKSUMS_NAME, CHECKSUMS_SIGNATURE_NAME), prerelease = true),
                    gitHubRelease("web-1.4.0_mobile-0.4.0"),
                    gitHubRelease("web-1.3.0_mobile-0.3.0"),
                )

            assertEquals(
                AppShareAddress(
                    "https://github.com/przemczan/not-home-alone/releases/download/web-1.4.0_mobile-0.4.0/nothomealone-0.4.0.apk",
                    AppSharePage.NewestApk,
                ),
                address(testAppInfo.copy(versionName = "0.5.0-beta.1")),
            )
        }

    @Test
    fun theIosAppSharesTheApkForAnAndroidPhone() =
        runBlocking {
            gitHub.releases += gitHubRelease("web-1.4.0_mobile-0.4.0")

            assertEquals(AppSharePage.NewestApk, address(testAppInfo.copy(buildFlavor = IOS_BUILD_FLAVOR)).opens)
        }

    @Test
    fun theLatestReleasesPageStandsInWhenGitHubGivesNoApk() =
        runBlocking {
            assertEquals(latestRelease, address(), "no version listed")

            gitHub.apiStatus = HttpStatusCode.Forbidden
            assertEquals(latestRelease, address(), "refused")

            gitHub.apiUnreachable = true
            assertEquals(latestRelease, address(), "unreachable")
        }

    @Test
    fun theLatestReleasesPageStandsInWhenGitHubIsTooSlow() =
        runTest {
            gitHub.apiStuck = true

            assertEquals(latestRelease, address())
        }

    private companion object {
        val latestRelease =
            AppShareAddress("https://github.com/przemczan/not-home-alone/releases/latest", AppSharePage.LatestRelease)
    }
}
