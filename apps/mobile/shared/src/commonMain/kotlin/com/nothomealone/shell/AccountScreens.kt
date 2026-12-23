package com.nothomealone.shell

import androidx.navigation.NavGraphBuilder
import com.nothomealone.live.InvalidatesOnLiveEvents
import kotlinx.coroutines.flow.Flow

/**
 * One of the member's own screens the account sheet opens (design 2.2), Profile or Settings; Settings
 * also has a row in More (2.1). Each registers in Koin, `single { … } bind AccountScreenEntry::class`; a
 * [Placeholder] of the same [key] gives way to a real entry, as for a [com.nothomealone.modules.ModuleEntry].
 * Its [invalidations] hear the platform's live events only, which the socket always subscribes to.
 */
interface AccountScreenEntry : InvalidatesOnLiveEvents {
    /** [AccountScreenKeys.PROFILE] or [AccountScreenKeys.SETTINGS]. */
    val key: String

    /** The route of its first screen: Profile's is pushed over the current tab, Settings' is a main screen in More. */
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
