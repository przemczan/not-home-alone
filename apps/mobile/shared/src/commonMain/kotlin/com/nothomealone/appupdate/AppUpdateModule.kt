package com.nothomealone.appupdate

import com.nothomealone.platform.AppInfo
import com.nothomealone.version.AppShareAddresses
import io.ktor.client.HttpClient
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.qualifier.named
import org.koin.dsl.module

private val gitHubClient = named("gitHub")

/**
 * The direct APK build's updater (docs/mobile-app/decisions/0026). The platform module binds [AppInstaller]
 * and [AppUpdateCache].
 */
val appUpdateModule: Module =
    module {
        single<HttpClient>(gitHubClient) { gitHubHttpClient(get(), get<AppInfo>().userAgent) }
        single { GitHubAppReleases(get(gitHubClient), get<AppInfo>().releaseRepository) }
        single { AppShareAddresses(get(), get()) }
        single { AppUpdateDownloader(get(gitHubClient), pinnedReleaseSigningKeys, get()) }
        viewModel { AppUpdatesViewModel(get(), get(), get(), get(), get(), get(), get(), get(), get()) }
    }
