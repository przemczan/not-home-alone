package com.nothomealone.version

import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.IOS_BUILD_FLAVOR

/** Where this build of the app gets its updates, which names the update prompt's button (docs/mobile-app/decisions/0011). */
enum class AppUpdateSource {
    PlayStore,
    FDroid,

    /** An APK installed by hand: its download page. */
    Download,

    /** The iOS app, which is built from the source in Xcode, as it is in no store: the repository's page. */
    Xcode,
    ;

    companion object {
        // The F-Droid clients that install the fdroid build; any other installer means a direct APK.
        private val fdroidClients =
            setOf("org.fdroid.fdroid", "org.fdroid.basic", "com.looker.droidify", "com.machiav3lli.fdroid")

        fun of(appInfo: AppInfo): AppUpdateSource =
            when {
                appInfo.buildFlavor == "play" -> PlayStore
                appInfo.buildFlavor == IOS_BUILD_FLAVOR -> Xcode
                appInfo.installerPackage in fdroidClients -> FDroid
                else -> Download
            }
    }
}

/**
 * Whether this build updates from within the app, through App updates: the direct APK only, as Play and
 * F-Droid installs update through their store (docs/mobile-app/decisions/0026) and iOS lets no app install one
 * (0033).
 */
fun AppInfo.updatesInApp(): Boolean = AppUpdateSource.of(this) == AppUpdateSource.Download

/** The page [AppUpdateSource.of] sends the member to for the update. */
fun AppInfo.updatePage(): String =
    when (AppUpdateSource.of(this)) {
        AppUpdateSource.PlayStore -> "https://play.google.com/store/apps/details?id=$applicationId"
        AppUpdateSource.FDroid -> "https://f-droid.org/packages/$applicationId/"
        AppUpdateSource.Download -> appDownloadPage
        AppUpdateSource.Xcode -> "https://github.com/$releaseRepository"
    }
