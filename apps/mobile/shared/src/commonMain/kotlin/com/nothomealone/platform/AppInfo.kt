package com.nothomealone.platform

/** What the app knows about its own build and the phone it runs on. */
data class AppInfo(
    val versionName: String,
    /** The store flavor: `play` or `fdroid` (docs/mobile-app/decisions/0011). */
    val buildFlavor: String,
    /** The package that installed the app, such as `com.android.vending`; null when installed by hand. */
    val installerPackage: String?,
    val system: SystemDescription,
) {
    /** Lets the server's session list name the phone, as `NotHomeAlone/0.1.0 (Android 16; Google Pixel 9)`. */
    val userAgent: String get() = "NotHomeAlone/$versionName (${system.release}; ${system.device})"
}

/** The operating system's release and the device's maker and model, as the member would name them. */
data class SystemDescription(
    val release: String,
    val device: String,
)

expect fun currentSystem(): SystemDescription
