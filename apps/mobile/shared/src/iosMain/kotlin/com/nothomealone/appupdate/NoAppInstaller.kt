package com.nothomealone.appupdate

import kotlinx.io.files.Path

/** iOS lets no app install apps, so the in-app updater isn't offered (docs/mobile-app/decisions/0033). */
internal object NoAppInstaller : AppInstaller {
    override fun mayInstall() = false

    override fun openInstallSetting() = Unit

    override suspend fun install(apk: Path): InstallOutcome = InstallOutcome.Failed(null)
}
