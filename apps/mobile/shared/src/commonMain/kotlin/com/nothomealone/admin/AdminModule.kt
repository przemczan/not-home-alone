package com.nothomealone.admin

import androidx.compose.runtime.getValue
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.admin.data.AdminQueries
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.ApiAdminRepository
import com.nothomealone.admin.family.FamilySettingsScreen
import com.nothomealone.admin.family.FamilySettingsViewModel
import com.nothomealone.admin.member.MemberRemovals
import com.nothomealone.admin.member.MemberScreen
import com.nothomealone.admin.member.MemberViewModel
import com.nothomealone.admin.members.MembersScreen
import com.nothomealone.admin.members.MembersViewModel
import com.nothomealone.auth.AuthRepository
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.links.PlatformScreen
import com.nothomealone.links.screenAt
import com.nothomealone.live.LiveProtocol
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.accounts_settings_mobile_server_updates
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.common_settings_sections_family
import com.nothomealone.server
import com.nothomealone.settings.backups.ApiBackupsRepository
import com.nothomealone.settings.backups.BackupsRepository
import com.nothomealone.settings.backups.BackupsScreen
import com.nothomealone.settings.backups.BackupsViewModel
import com.nothomealone.settings.updates.ApiUpdatesRepository
import com.nothomealone.settings.updates.UpdatesRepository
import com.nothomealone.settings.updates.UpdatesScreen
import com.nothomealone.settings.updates.UpdatesViewModel
import com.nothomealone.shell.AccountScreens
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.serialization.Serializable
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.module

/** Members, a main screen in More, which Settings opens too. */
@Serializable
data object MembersRoute

/**
 * A member's page, pushed from a row of Members or opened by a `/members/<id>` link.
 * [fromMembers] says Members is right behind it, for the page to go back to once it removed the member.
 */
@Serializable
data class MemberRoute(
    val memberId: String,
    val fromMembers: Boolean = false,
)

/** Family, with its modules, pushed from Settings and Members. */
@Serializable
data object FamilySettingsRoute

/** Backups, pushed from Settings. */
@Serializable
data object BackupsRoute

/** Server updates, pushed from Settings and About. */
@Serializable
data object UpdatesRoute

/**
 * The admin screens, which Settings' Family group opens. Each says it isn't open to a member the rules in
 * [MemberAccess.kt][familyRows] don't offer it to, such as one who followed a link ([AdminGate]).
 */
object AdminScreens {
    /** The web paths the app opens natively, as [com.nothomealone.links.LinkRouter]'s platform screens. */
    val linkScreens: Map<String, PlatformScreen> =
        mapOf(
            AdminWebPaths.MEMBERS to { segments ->
                when (segments.size) {
                    0 -> MembersRoute
                    1 -> MemberRoute(segments.single())
                    else -> null
                }
            },
            AdminWebPaths.FAMILY to screenAt(FamilySettingsRoute),
            AdminWebPaths.MODULES to screenAt(FamilySettingsRoute),
            AdminWebPaths.BACKUPS to screenAt(BackupsRoute),
            AdminWebPaths.UPDATES to screenAt(UpdatesRoute),
        )

    /**
     * A switch adds or drops a module from Family and from every member's Permissions. `permissions-changed`
     * reaches only the member whose permissions changed, never the admin on their page, so it loads nothing here.
     */
    val invalidations: Map<String, Set<String>> =
        mapOf(
            LiveProtocol.MODULE_SWITCHED to setOf(AdminQueries.MODULES, AdminQueries.PERMISSIONS),
        )

    fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<MembersRoute> {
            AdminGate(Res.string.accounts_members_title, FamilyRow.Members, navigator) {
                MembersScreen(navigator = navigator)
            }
        }
        composable<MemberRoute> { entry ->
            // Whether the viewer may open this member is the page's to say, once the member is loaded.
            AdminGate(Res.string.accounts_members_title, FamilyRow.Members, navigator) {
                val route = entry.toRoute<MemberRoute>()
                MemberScreen(memberId = route.memberId, fromMembers = route.fromMembers, navigator = navigator)
            }
        }
        composable<FamilySettingsRoute> {
            AdminGate(Res.string.common_settings_sections_family, FamilyRow.Family, navigator) {
                FamilySettingsScreen(navigator = navigator)
            }
        }
        composable<BackupsRoute> {
            AdminGate(Res.string.common_settings_sections_backups, FamilyRow.Backups, navigator) {
                BackupsScreen(navigator = navigator)
            }
        }
        composable<UpdatesRoute> {
            AdminGate(Res.string.accounts_settings_mobile_server_updates, FamilyRow.Updates, navigator) {
                UpdatesScreen(navigator = navigator)
            }
        }
    }
}

/** The web's pages of the admin screens: their links, and where "Continue on the web" (13.7) goes on. */
object AdminWebPaths {
    const val MEMBERS = "/members"
    const val FAMILY = "/settings/family"
    const val MODULES = "/settings/modules"
    const val BACKUPS = "/settings/backups"
    const val UPDATES = "/settings/updates"

    /** "More on the web": the web's Settings, with Files, Email, Sign-in providers and the Audit log. */
    const val SETTINGS = "/settings"

    fun member(memberId: String): String = "$MEMBERS/$memberId"
}

/** The admin screens' repository, and their ViewModels. */
@OptIn(ExperimentalCoroutinesApi::class)
val adminModule: Module =
    module {
        single { ApiAdminRepository(get(), get(), get(), get(), get()) } bind AdminRepository::class
        single { MemberRemovals() }
        single { ApiBackupsRepository(get(), get()) } bind BackupsRepository::class
        single { ApiUpdatesRepository(get(), get(), get()) } bind UpdatesRepository::class
        viewModel {
            val session = get<AuthRepository>().session
            val instanceLanguage = get<InstanceLanguage>()
            // The family's language, which an invitation's email is in unless another is chosen.
            val familyLanguage = session.flatMapLatest { state -> state.server?.let(instanceLanguage::defaultLanguage) ?: flowOf(null) }
            MembersViewModel(get(), session, familyLanguage, get(), get(), get<AccountScreens>().profile?.route)
        }
        viewModel { params ->
            val authRepository = get<AuthRepository>()
            MemberViewModel(params.get(), get(), authRepository.session, authRepository::refreshProfile, get(), get(), get())
        }
        viewModel { FamilySettingsViewModel(get(), get()) }
        viewModel { BackupsViewModel(get(), get()) }
        viewModel { UpdatesViewModel(get(), get(), get(), get<AuthRepository>().session, get()) }
    }
