package com.nothomealone.di

import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.apiHttpClient
import com.nothomealone.data.upload.TusClient
import com.nothomealone.platform.AppInfo
import io.ktor.client.HttpClient
import org.koin.core.KoinApplication
import org.koin.core.context.startKoin
import org.koin.core.module.Module
import org.koin.dsl.KoinAppDeclaration
import org.koin.dsl.module

/** What the app's features share: the API's HTTP client and uploads (docs/mobile-app/decisions/0009). */
val appModule: Module =
    module {
        // Signed out until sign-in brings the token store (docs/mobile-app/decisions/0006).
        single<TokenProvider> { TokenProvider { null } }
        single<HttpClient> {
            apiHttpClient(
                engine = get(),
                appInfo = get(),
                tokenProvider = get(),
                onUnauthorized = {},
            )
        }
        single { TusClient(get()) }
    }

/** The platform's implementations: the HTTP engine now; secure storage and the database later. */
expect val platformModule: Module

/** Starts Koin with the app's modules; [appInfo] comes from the app module's build. */
fun initKoin(
    appInfo: AppInfo,
    config: KoinAppDeclaration = {},
): KoinApplication =
    startKoin {
        config()
        modules(module { single { appInfo } }, platformModule, appModule)
    }
