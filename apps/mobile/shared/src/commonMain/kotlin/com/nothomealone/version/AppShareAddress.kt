package com.nothomealone.version

import com.nothomealone.appupdate.GitHubAppReleases
import com.nothomealone.platform.AppInfo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.time.Duration.Companion.seconds

/** Where another phone installs the app from: the [url] of what it [opens]. */
data class AppShareAddress(
    val url: String,
    val opens: AppSharePage,
)

/** What an [AppShareAddress] opens on the other phone. */
enum class AppSharePage {
    PlayStore,
    FDroid,

    /** The newest stable APK on GitHub, which downloads at once. */
    NewestApk,

    /** The latest release's page on GitHub, where the member picks the APK. */
    LatestRelease,
}

/** Finds the address that shares the app from where this phone installed it (docs/mobile-app/decisions/0026). */
class AppShareAddresses(
    private val appInfo: AppInfo,
    private val releases: GitHubAppReleases,
) {
    /** The store's page at once, or the newest stable APK as GitHub lists it now, never a beta. */
    suspend fun find(): AppShareAddress =
        when (AppUpdateSource.of(appInfo)) {
            AppUpdateSource.PlayStore -> AppShareAddress(appInfo.updatePage(), AppSharePage.PlayStore)

            AppUpdateSource.FDroid -> AppShareAddress(appInfo.updatePage(), AppSharePage.FDroid)

            // No address installs the app on another iPhone, so the iOS app shares the APK for an Android phone.
            AppUpdateSource.Download, AppUpdateSource.Xcode -> newestApk() ?: latestRelease()
        }

    /** Null when GitHub can't be reached, refuses, lists no version or takes too long. */
    private suspend fun newestApk(): AppShareAddress? =
        try {
            withTimeoutOrNull(GITHUB_TIMEOUT) { releases.versions(includeBetas = false) }
                ?.firstOrNull()
                ?.let { AppShareAddress(it.apk.url, AppSharePage.NewestApk) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }

    // Every stable release carries the app's APK (docs/mobile-app/releasing.md).
    private fun latestRelease() =
        AppShareAddress("https://github.com/${appInfo.releaseRepository}/releases/latest", AppSharePage.LatestRelease)

    private companion object {
        val GITHUB_TIMEOUT = 5.seconds
    }
}
