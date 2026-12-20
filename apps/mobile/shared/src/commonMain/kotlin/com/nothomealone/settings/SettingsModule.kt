package com.nothomealone.settings

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.nothomealone.admin.AdminScreens
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.appupdate.AppUpdatesScreen
import com.nothomealone.live.LiveProtocol
import com.nothomealone.settings.notifications.ApiNotificationSettingsRepository
import com.nothomealone.settings.notifications.NotificationSettingsRepository
import com.nothomealone.settings.notifications.NotificationSettingsScreen
import com.nothomealone.settings.notifications.NotificationSettingsViewModel
import com.nothomealone.settings.sessions.ApiSessionsRepository
import com.nothomealone.settings.sessions.SessionsRepository
import com.nothomealone.settings.sessions.SessionsScreen
import com.nothomealone.settings.sessions.SessionsViewModel
import com.nothomealone.settings.signinmethods.data.ApiSignInMethodsRepository
import com.nothomealone.settings.signinmethods.data.SignInMethodsRepository
import com.nothomealone.settings.signinmethods.ui.SignInMethodsScreen
import com.nothomealone.settings.signinmethods.ui.SignInMethodsViewModel
import com.nothomealone.shell.AccountScreenEntry
import com.nothomealone.shell.AccountScreenKeys
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.module

/** Design 5.1, pushed from the More sheet and the account sheet. */
@Serializable
data object SettingsRoute

/** Design 5.2, with quiet hours (5.3) as its sheet. */
@Serializable
data object NotificationSettingsRoute

/** Design 5.6. */
@Serializable
data object SessionsRoute

/** Designs 13.1–13.13. */
@Serializable
data object SignInMethodsRoute

/** Design 5.7. */
@Serializable
data object AboutRoute

/** About › Open-source licences. */
@Serializable
data object LicencesRoute

/** About › Data licences. */
@Serializable
data object DataLicencesRoute

/** The member's settings, as the shell's Settings entry (design 5.1–5.7). */
object SettingsScreenEntry : AccountScreenEntry {
    override val key: String = AccountScreenKeys.SETTINGS

    override val route: Any = SettingsRoute

    // No event says the notification settings changed, but the types the member may receive follow the
    // modules switched on and their permission on each. The admin screens Settings opens add their own.
    override val invalidations: Map<String, Set<String>> =
        mergeInvalidations(
            mapOf(
                LiveProtocol.MODULE_SWITCHED to setOf(SettingsQueries.NOTIFICATIONS),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(SettingsQueries.NOTIFICATIONS),
            ),
            AdminScreens.invalidations,
        )

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<SettingsRoute> { SettingsScreen(navigator = navigator) }
        composable<NotificationSettingsRoute> { NotificationSettingsScreen(navigator = navigator) }
        composable<SessionsRoute> { SessionsScreen(navigator = navigator) }
        composable<SignInMethodsRoute> { SignInMethodsScreen(navigator = navigator) }
        composable<AboutRoute> { AboutScreen(navigator = navigator) }
        composable<LicencesRoute> { LicencesScreen(navigator = navigator) }
        composable<DataLicencesRoute> { DataLicencesScreen(navigator = navigator) }
        composable<AppUpdatesRoute> { AppUpdatesScreen(onBack = navigator::back) }
        with(AdminScreens) { graph(navigator) }
    }
}

/** [first] and [second] as one map, the queries of an event both name joined. */
private fun mergeInvalidations(
    first: Map<String, Set<String>>,
    second: Map<String, Set<String>>,
): Map<String, Set<String>> = (first.keys + second.keys).associateWith { first[it].orEmpty() + second[it].orEmpty() }

val settingsModule: Module =
    module {
        single { SettingsScreenEntry } bind AccountScreenEntry::class
        viewModel { SettingsViewModel(get(), get(), get(), get(), get(), get(), get(), get()) }
        viewModel { AboutViewModel(get(), get(), get()) }
        single { ApiNotificationSettingsRepository(get(), get()) } bind NotificationSettingsRepository::class
        viewModel { NotificationSettingsViewModel(get()) }
        single { ApiSessionsRepository(get(), get()) } bind SessionsRepository::class
        // Ending every session signs this phone out on the phone only: the server's session is gone already.
        viewModel { SessionsViewModel(get(), get()) }
        single { ApiSignInMethodsRepository(get(), get(), get()) } bind SignInMethodsRepository::class
        viewModel { SignInMethodsViewModel(get(), get(), get(), get(), get()) }
    }
