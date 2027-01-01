package com.nothomealone.di

import com.nothomealone.admin.adminModule
import com.nothomealone.applock.appLockModule
import com.nothomealone.appupdate.appUpdateModule
import com.nothomealone.auth.AppLinkInbox
import com.nothomealone.auth.AppSignIn
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.ServerAddressLinks
import com.nothomealone.auth.ServerAddressViewModel
import com.nothomealone.auth.SessionEnded
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignInViewModel
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.calendar.calendarModule
import com.nothomealone.chat.chatModule
import com.nothomealone.comments.commentsModule
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.apiHttpClient
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.local.AppDatabaseCleaner
import com.nothomealone.data.upload.TusClient
import com.nothomealone.documents.documentsModule
import com.nothomealone.files.filesModule
import com.nothomealone.language.AppLanguage
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.live.KtorLiveTransport
import com.nothomealone.live.LiveEventStream
import com.nothomealone.live.LiveTransport
import com.nothomealone.live.LiveUpdatesClient
import com.nothomealone.location.locationModule
import com.nothomealone.location.phone.locationPhoneModule
import com.nothomealone.members.ApiMembersRepository
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModulesOnBackStack
import com.nothomealone.notes.notesModule
import com.nothomealone.notifications.push.pushModule
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.CoilCacheCleaner
import com.nothomealone.profile.profileModule
import com.nothomealone.settings.settingsModule
import com.nothomealone.shell.AccountScreenEntry
import com.nothomealone.shell.shellModule
import com.nothomealone.shoppinglist.shoppingListModule
import com.nothomealone.states.OfflineState
import com.nothomealone.tasks.rewards.rewardsModule
import com.nothomealone.tasks.tasksModule
import com.nothomealone.version.ApiDeprecation
import com.nothomealone.version.VersionGate
import com.nothomealone.version.installApiDeprecation
import io.ktor.client.HttpClient
import kotlinx.coroutines.launch
import org.koin.core.KoinApplication
import org.koin.core.context.startKoin
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.KoinAppDeclaration
import org.koin.dsl.bind
import org.koin.dsl.binds
import org.koin.dsl.module
import kotlin.time.Clock

/**
 * What the app's features share: the API's HTTP client, the session, uploads, live updates and the shell
 * (docs/mobile-app/decisions/0009).
 */
val appModule: Module =
    module {
        includes(
            shellModule,
            profileModule,
            settingsModule,
            adminModule,
            shoppingListModule,
            filesModule,
            chatModule,
            notesModule,
            calendarModule,
            documentsModule,
            tasksModule,
            rewardsModule,
            commentsModule,
            pushModule,
            locationModule,
            locationPhoneModule,
            appUpdateModule,
            appLockModule,
        )
        single { BearerTokenStore(get()) } binds arrayOf(TokenProvider::class, SignOutCleaner::class)
        single { CoilCacheCleaner(get()) } bind SignOutCleaner::class
        // The phone's database, which the platform module builds, belongs to the member.
        single { AppDatabaseCleaner(get()) } bind SignOutCleaner::class
        single<HttpClient> {
            // Read when a call answers, not now: the session and the version gate need this client themselves.
            val scope = this
            apiHttpClient(
                engine = get(),
                appInfo = get(),
                tokenProvider = get(),
                // In the app's scope, not the request's: the sign-out cancels the screens' loads, the one that got
                // the 401 among them, and waits on cleaners that may wait on that request's own work.
                onUnauthorized = { scope.get<AppScope>().launch { scope.get<SessionEnded>().sessionEnded() } },
                onProblem = { problem -> scope.get<VersionGate>().onProblem(problem) },
                configure = { installApiDeprecation(scope.get()) },
            )
        }
        single {
            val session = get<AuthRepository>().session
            TusClient(
                client = get(),
                serverOrigin = { (session.value as? SessionState.SignedIn ?: throw NotSignedInException()).server.origin },
            )
        }
        // The time screens show, such as Today's date and greeting; tests fix it.
        single<Clock> { Clock.System }
        single { ApiDeprecation() }
        single { AppScope() }
        single { OfflineState(get(), get()) }
        single { AppLanguage(get(), get()) }
        single { InstanceLanguage(get(), get()) }
        single { QueryCache() } bind SignOutCleaner::class
        single { ModulesOnBackStack() }
        single { MetaCheck(get()) }
        single { VersionGate(get()) }
        single { NativePasskeys(get(), get<VersionGate>().meta) }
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
                phoneAccountSignIn = get(),
                nativePasskeys = get(),
            )
        } bind SessionEnded::class
        single { ServerAddressLinks(get<AppInfo>().appSignInRedirectUri, get(), get(), get()) }
        single { SignedInApi(get(), get<AuthRepository>().session) }
        single<MembersRepository> { ApiMembersRepository(get(), get(), get<AuthRepository>().session) }
        single<LiveTransport> { KtorLiveTransport(get()) }
        single { LiveEventStream() }
        single {
            val scope = this
            LiveUpdatesClient(
                transport = get(),
                session = get<AuthRepository>().session,
                tokenProvider = get(),
                sessionEnded = get(),
                networkMonitor = get(),
                appForeground = get(),
                modulesOnBackStack = get(),
                moduleEntries = { scope.getAll<ModuleEntry>() },
                queryCache = get(),
                accountScreens = { scope.getAll<AccountScreenEntry>() },
                eventStream = get(),
            )
        }
        viewModel { ServerAddressViewModel(get(), get(), get()) }
        viewModel { SignInViewModel(get(), get(), get(), get(), get(), get()) }
    }

/**
 * The platform's implementations: the HTTP engine, the device settings, the database, secure storage, the
 * browser, and the phone account sign-in none has until the Play build's own module replaces it.
 */
expect val platformModule: Module

/**
 * Starts Koin with the app's modules; [appInfo] comes from the app module's build. [config] comes after
 * them, so the app module's flavor definitions replace the platform's defaults (docs/mobile-app/decisions/0011).
 */
fun initKoin(
    appInfo: AppInfo,
    config: KoinAppDeclaration = {},
): KoinApplication =
    startKoin {
        modules(module { single { appInfo } }, platformModule, appModule)
        config()
    }
