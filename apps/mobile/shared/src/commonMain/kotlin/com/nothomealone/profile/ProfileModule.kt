package com.nothomealone.profile

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.profile.image.profileImageModule
import com.nothomealone.shell.AccountScreenEntry
import com.nothomealone.shell.AccountScreenKeys
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.module

/** The member's own profile, pushed from Settings, open on the [panel] of a setting looked for there, by [ProfilePanel]'s name. */
@Serializable
data class ProfileRoute(
    val panel: String? = null,
)

/** The member's own profile, as the shell's Profile entry (accounts-and-access 0013). */
object ProfileScreenEntry : AccountScreenEntry {
    override val key: String = AccountScreenKeys.PROFILE

    override val route: Any = ProfileRoute()

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<ProfileRoute> { entry ->
            val panel = entry.toRoute<ProfileRoute>().panel
            ProfileScreen(navigator = navigator, openPanel = ProfilePanel.entries.firstOrNull { it.name == panel })
        }
    }
}

val profileModule: Module =
    module {
        includes(profileImageModule)
        single { ProfileScreenEntry } bind AccountScreenEntry::class
        single<ProfileRepository> { ApiProfileRepository(get(), get(), get(), get(), get()) }
        viewModel { ProfileViewModel(get(), get(), get(), get(), get(), get()) }
    }
