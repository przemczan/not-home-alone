package com.nothomealone.admin

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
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
import com.nothomealone.admin.modules.ModulesSettingsScreen
import com.nothomealone.admin.modules.ModulesSettingsViewModel
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.links.PlatformScreen
import com.nothomealone.links.screenAt
import com.nothomealone.live.LiveProtocol
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.common_settings_family_group
import com.nothomealone.resources.common_settings_modules_title
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.common_settings_sections_updates
import com.nothomealone.server
import com.nothomealone.settings.backups.ApiBackupsRepository
import com.nothomealone.settings.backups.BackupsRepository
import com.nothomealone.settings.backups.BackupsScreen
import com.nothomealone.settings.backups.BackupsViewModel
import com.nothomealone.settings.updates.ApiUpdatesRepository
import com.nothomealone.settings.updates.UpdatesRepository
import com.nothomealone.settings.updates.UpdatesScreen
import com.nothomealone.settings.updates.UpdatesViewModel
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.NotAvailableScreen
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.module

/** Design 14.1–14.3, 14.9–14.11 and 14.15, pushed from Settings › Members. */
@Serializable
data object MembersRoute

/**
 * Designs 14.4–14.6, 14.12 and 14.13, pushed from a row of Members or opened by a `/members/<id>` link.
 * [fromMembers] says Members is right behind it, for the page to go back to once it removed the member.
 */
@Serializable
data class MemberRoute(
    val memberId: String,
    val fromMembers: Boolean = false,
)

/** Design 14.7, pushed from Settings › Name and time zone. */
@Serializable
data object FamilySettingsRoute

/** Designs 14.8 and 14.14, pushed from Settings › Modules. */
@Serializable
data object ModulesSettingsRoute

/** Designs 15.1 and 15.5, pushed from Settings › Backups. */
@Serializable
data object BackupsRoute

/** Designs 15.2–15.7, pushed from Settings › Updates. */
@Serializable
data object UpdatesRoute

/**
 * The admin screens, which Settings' Family group opens (designs 5.1 and 5.8). Each shows 11.14 to a member the
 * rules in [MemberAccess.kt][familyRows] don't offer it to, such as one who followed a link.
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
            AdminWebPaths.MODULES to screenAt(ModulesSettingsRoute),
            AdminWebPaths.BACKUPS to screenAt(BackupsRoute),
            AdminWebPaths.UPDATES to screenAt(UpdatesRoute),
        )

    /**
     * A switch adds or drops a module from Modules and from every member's Permissions. `permissions-changed`
     * reaches only the member whose permissions changed, never the admin on their page, so it loads nothing here.
     */
    val invalidations: Map<String, Set<String>> =
        mapOf(
            LiveProtocol.MODULE_SWITCHED to setOf(AdminQueries.MODULES, AdminQueries.PERMISSIONS),
        )

    fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<MembersRoute> {
            AdminGate(Res.string.accounts_members_title, navigator, { FamilyRow.Members in familyRows(it) }) {
                MembersScreen(navigator = navigator)
            }
        }
        composable<MemberRoute> { entry ->
            // Whether the viewer may open this member is the page's to say, once the member is loaded.
            AdminGate(Res.string.accounts_members_title, navigator, { FamilyRow.Members in familyRows(it) }) {
                val route = entry.toRoute<MemberRoute>()
                MemberScreen(memberId = route.memberId, fromMembers = route.fromMembers, navigator = navigator)
            }
        }
        composable<FamilySettingsRoute> {
            AdminGate(Res.string.common_settings_family_group, navigator, { FamilyRow.Family in familyRows(it) }) {
                FamilySettingsScreen(navigator = navigator)
            }
        }
        composable<ModulesSettingsRoute> {
            AdminGate(Res.string.common_settings_modules_title, navigator, { FamilyRow.Modules in familyRows(it) }) {
                ModulesSettingsScreen(navigator = navigator)
            }
        }
        composable<BackupsRoute> {
            AdminGate(Res.string.common_settings_sections_backups, navigator, { FamilyRow.Backups in familyRows(it) }) {
                BackupsScreen(navigator = navigator)
            }
        }
        composable<UpdatesRoute> {
            AdminGate(Res.string.common_settings_sections_updates, navigator, { FamilyRow.Updates in familyRows(it) }) {
                UpdatesScreen(navigator = navigator)
            }
        }
    }
}

/**
 * Shows [content] to a viewer [allowed] lets in, and design 11.14 titled [title] to anyone else, such as a member
 * who followed a link to a page Settings doesn't offer them.
 */
@Composable
private fun AdminGate(
    title: StringResource,
    navigator: ShellNavigator,
    allowed: (SignedInMember) -> Boolean,
    authRepository: AuthRepository = koinInject(),
    content: @Composable () -> Unit,
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val viewer = (session as? SessionState.SignedIn)?.member ?: return
    if (allowed(viewer)) content() else NotAvailableScreen(title = stringResource(title), onBack = navigator::back)
}

/** The web's pages of the admin screens: their links, and where "Continue on the web" (13.7) goes on. */
object AdminWebPaths {
    const val MEMBERS = "/members"
    const val FAMILY = "/settings/family"
    const val MODULES = "/settings/modules"
    const val BACKUPS = "/settings/backups"
    const val UPDATES = "/settings/updates"

    /** "More settings on the web": the web's Settings, with Files, Email, Sign-in providers and the Audit log. */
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
            MembersViewModel(get(), session, familyLanguage, get())
        }
        viewModel { params ->
            val authRepository = get<AuthRepository>()
            MemberViewModel(params.get(), get(), authRepository.session, authRepository::refreshProfile, get(), get())
        }
        viewModel { FamilySettingsViewModel(get()) }
        viewModel { ModulesSettingsViewModel(get()) }
        viewModel { BackupsViewModel(get()) }
        viewModel { UpdatesViewModel(get(), get(), get(), get<AuthRepository>().session) }
    }
