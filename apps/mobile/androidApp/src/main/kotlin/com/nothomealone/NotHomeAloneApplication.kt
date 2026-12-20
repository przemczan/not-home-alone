package com.nothomealone

import android.app.Application
import android.content.Context
import com.nothomealone.di.initKoin
import com.nothomealone.notifications.push.startPush
import com.nothomealone.platform.androidAppInfo
import org.koin.dsl.module

class NotHomeAloneApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        initKoin(
            androidAppInfo(
                context = this,
                versionName = BuildConfig.VERSION_NAME,
                buildFlavor = BuildConfig.FLAVOR,
                appSignInRedirectUri = BuildConfig.APP_SIGN_IN_REDIRECT_URI,
                appDownloadPage = BuildConfig.APP_DOWNLOAD_PAGE,
                releaseRepository = BuildConfig.RELEASE_REPOSITORY,
            ),
        ) {
            modules(module { single<Context> { this@NotHomeAloneApplication } }, flavorModule, buildTypeModule)
        }.koin.startPush()
    }
}
