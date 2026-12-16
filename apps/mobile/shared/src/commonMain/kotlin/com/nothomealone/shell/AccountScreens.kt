package com.nothomealone.shell

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_nav_settings
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.ic_user
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * One of the member's own screens the account sheet opens (design 2.2), Profile or Settings; Settings
 * also has a row in More (2.1). Each registers in Koin, `single { … } bind AccountScreenEntry::class`, and
 * replaces its [Placeholder] the way a [com.nothomealone.modules.ModuleEntry] does: a real entry of the
 * same [key] wins, and its Task deletes the placeholder's line in [placeholderAccountScreens].
 */
interface AccountScreenEntry {
    /** [AccountScreenKeys.PROFILE] or [AccountScreenKeys.SETTINGS]. */
    val key: String

    /** The route of its first screen, which the shell pushes over the current tab. */
    val route: Any

    /** Adds its screens, [route] among them, to the shell's graph. */
    fun NavGraphBuilder.graph(navigator: ShellNavigator)

    /**
     * The count on its More row, such as an update waiting; null for none. Made once, as
     * [com.nothomealone.modules.ModuleEntry.unreadCount].
     */
    val unreadCount: Flow<Int>? get() = null
}

/** Profile and Settings as registered: one entry per key, a real one replacing its placeholder. */
class AccountScreens(
    registered: () -> List<AccountScreenEntry>,
) {
    val entries: List<AccountScreenEntry> by lazy { replacingPlaceholders(registered(), AccountScreenEntry::key) }

    val profile: AccountScreenEntry? get() = entries.firstOrNull { it.key == AccountScreenKeys.PROFILE }

    val settings: AccountScreenEntry? get() = entries.firstOrNull { it.key == AccountScreenKeys.SETTINGS }
}

object AccountScreenKeys {
    const val PROFILE = "profile"
    const val SETTINGS = "settings"
}

/** Profile and Settings until their Tasks bring them, one line each. */
val placeholderAccountScreens: Module =
    module {
        single { ProfileComingSoon } bind AccountScreenEntry::class
        single { SettingsComingSoon } bind AccountScreenEntry::class
    }

/** A stand-in for one of the member's screens: "Coming to the app", opening [webPath] on the web. */
abstract class ComingSoonAccountScreen(
    final override val key: String,
    final override val route: Any,
    private val title: StringResource,
    private val icon: DrawableResource,
    private val webPath: String,
) : AccountScreenEntry,
    Placeholder {
    final override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable(route = this@ComingSoonAccountScreen.route::class) {
            ComingSoonScreen(title = stringResource(title), icon = icon, webPath = webPath, navigator = navigator, tabRoot = false)
        }
    }
}

@Serializable
data object ProfileComingSoonRoute

data object ProfileComingSoon : ComingSoonAccountScreen(
    key = AccountScreenKeys.PROFILE,
    route = ProfileComingSoonRoute,
    title = Res.string.common_account_menu_profile,
    icon = Res.drawable.ic_user,
    webPath = "/account/profile",
)

@Serializable
data object SettingsComingSoonRoute

data object SettingsComingSoon : ComingSoonAccountScreen(
    key = AccountScreenKeys.SETTINGS,
    route = SettingsComingSoonRoute,
    title = Res.string.common_nav_settings,
    icon = Res.drawable.ic_settings,
    webPath = "/account/notifications",
)
