package com.nothomealone.di

import com.nothomealone.auth.AppLinkInbox
import com.nothomealone.auth.AppSignIn
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.ServerAddressViewModel
import com.nothomealone.auth.SessionEnded
import com.nothomealone.auth.SignInViewModel
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.apiHttpClient
import com.nothomealone.data.upload.TusClient
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.CoilCacheCleaner
import com.nothomealone.version.VersionGate
import io.ktor.client.HttpClient
import org.koin.core.KoinApplication
import org.koin.core.context.startKoin
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.KoinAppDeclaration
import org.koin.dsl.bind
import org.koin.dsl.binds
import org.koin.dsl.module

/** What the app's features share: the API's HTTP client, the session and uploads (docs/mobile-app/decisions/0009). */
val appModule: Module =
    module {
        single { BearerTokenStore(get()) } binds arrayOf(TokenProvider::class, SignOutCleaner::class)
        single { CoilCacheCleaner(get()) } bind SignOutCleaner::class
        single<HttpClient> {
            // Read when a call answers, not now: the session and the version gate need this client themselves.
            val scope = this
            apiHttpClient(
                engine = get(),
                appInfo = get(),
                tokenProvider = get(),
                onUnauthorized = { scope.get<SessionEnded>().sessionEnded() },
                onProblem = { problem -> scope.get<VersionGate>().onProblem(problem) },
            )
        }
        single { TusClient(get()) }
        single { MetaCheck(get()) }
        single { VersionGate(get()) }
        single { AppSignIn(get<AppInfo>().appSignInRedirectUri) }
        single { AppLinkInbox() }
        single {
            val scope = this
            AuthRepository(
                httpClient = get(),
                tokenStore = get(),
                deviceSettings = get(),
                redirectUri = get<AppInfo>().appSignInRedirectUri,
                signOutCleaners = { scope.getAll<SignOutCleaner>() },
                queuedChangesCounters = { scope.getAll<QueuedChangesCounter>() },
            )
        } bind SessionEnded::class
        viewModel { ServerAddressViewModel(get(), get()) }
        viewModel { SignInViewModel(get(), get(), get(), get(), get(), get()) }
    }

/** The platform's implementations: the HTTP engine, the device settings, secure storage and the browser. */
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
