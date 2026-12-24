package com.nothomealone.platform

/** What the app knows about its own build and the phone it runs on. */
data class AppInfo(
    val versionName: String,
    /** The application ID, as the stores list the app (docs/mobile-app/decisions/0021). */
    val applicationId: String,
    /** The store flavor: `play` or `fdroid` (docs/mobile-app/decisions/0011), or [IOS_BUILD_FLAVOR]. */
    val buildFlavor: String,
    /** The package that installed the app, such as `com.android.vending`; null when installed by hand. */
    val installerPackage: String?,
    val system: SystemDescription,
    /** The app link, on the app's own scheme, the sign-in code returns to (docs/mobile-app/decisions/0023). */
    val appSignInRedirectUri: String,
    /** Where a direct APK install downloads its update (docs/mobile-app/decisions/0018). */
    val appDownloadPage: String,
    /** The GitHub repository, as `owner/repo`, whose releases the in-app updater reads (docs/mobile-app/decisions/0026). */
    val releaseRepository: String,
) {
    /** Lets the server's session list name the phone, as `NotHomeAlone/0.1.0 (Android 16; Google Pixel 9)`. */
    val userAgent: String get() = "NotHomeAlone/$versionName (${system.release}; ${system.device})"
}

/** The [AppInfo.buildFlavor] of the iOS app, which has one build only (docs/mobile-app/decisions/0033). */
const val IOS_BUILD_FLAVOR: String = "ios"

/** The operating system's release and the device's maker and model, as the member would name them. */
data class SystemDescription(
    val release: String,
    val device: String,
)

expect fun currentSystem(): SystemDescription
