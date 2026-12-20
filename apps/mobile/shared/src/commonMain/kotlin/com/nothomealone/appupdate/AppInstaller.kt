package com.nothomealone.appupdate

import kotlinx.io.files.Path

/**
 * Hands a verified APK to the system's installer (docs/mobile-app/decisions/0026). The platform module binds
 * Android's, over PackageInstaller (docs/mobile-app/decisions/0011).
 */
interface AppInstaller {
    /** Whether the member let the app install apps; Android asks this once, in its own settings. */
    fun mayInstall(): Boolean

    /** Opens the system setting where the member lets the app install apps. */
    fun openInstallSetting()

    /** Installs [apk] over this app; Android asks the member to confirm first. */
    suspend fun install(apk: Path): InstallOutcome
}

/** How an install ended, when it ended with the app still running. */
sealed interface InstallOutcome {
    /** Installed: Android usually closes the app first, so this is rarely heard. */
    data object Installed : InstallOutcome

    /** The member cancelled Android's confirmation. */
    data object Cancelled : InstallOutcome

    /** Android refused it, with its own [reason] when it gave one. */
    data class Failed(
        val reason: String?,
    ) : InstallOutcome
}
