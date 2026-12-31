package com.nothomealone.settings

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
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

/** Settings, a main screen in More. */
@Serializable
data object SettingsRoute

/** Settings › Notifications, open on the panel of what was looked for: its [quietHours], or a [type] as the server names it. */
@Serializable
data class NotificationSettingsRoute(
    val quietHours: Boolean = false,
    val type: String? = null,
)

/** Settings › Signed-in devices. */
@Serializable
data object SessionsRoute

/** Settings › Sign-in methods. */
@Serializable
data object SignInMethodsRoute

/** Settings › About. */
@Serializable
data object AboutRoute

/** About › Licences. */
@Serializable
data object LicencesRoute

/** About › Map data. */
@Serializable
data object DataLicencesRoute

/** The member's settings, as the shell's Settings entry. */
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
        composable<NotificationSettingsRoute> { entry ->
            val route = entry.toRoute<NotificationSettingsRoute>()
            NotificationSettingsScreen(navigator, openQuietHours = route.quietHours, openType = route.type)
        }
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
        single { SettingsGlances(get(), get(), get(), get(), get(), get()) }
        viewModel { SettingsViewModel(get(), get(), get(), get(), get(), get(), get(), get(), get()) }
        viewModel { AppLockSettingViewModel(get(), get()) }
        viewModel { AboutViewModel(get(), get(), get(), get()) }
        single { ApiNotificationSettingsRepository(get(), get()) } bind NotificationSettingsRepository::class
        viewModel { NotificationSettingsViewModel(get(), get()) }
        single { ApiSessionsRepository(get(), get()) } bind SessionsRepository::class
        // Ending every session signs this phone out on the phone only: the server's session is gone already.
        viewModel { SessionsViewModel(get(), get(), get(), get()) }
        single { ApiSignInMethodsRepository(get(), get(), get()) } bind SignInMethodsRepository::class
        viewModel { SignInMethodsViewModel(get(), get(), get(), get(), get(), get()) }
    }
