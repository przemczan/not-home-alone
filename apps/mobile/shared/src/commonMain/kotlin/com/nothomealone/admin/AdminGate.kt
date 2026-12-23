package com.nothomealone.admin

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_recovery_codes_text
import com.nothomealone.resources.accounts_settings_mobile_second_step_text
import com.nothomealone.resources.mobile_states_ask_admin
import com.nothomealone.resources.mobile_states_ask_named
import com.nothomealone.resources.mobile_states_ask_parent
import com.nothomealone.resources.mobile_states_only_admins
import com.nothomealone.resources.mobile_states_only_parents
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.settings.signinmethods.ui.secondStepBanner
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.NotAvailableScreen
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Shows [content] to a viewer whose Family group has [row], and to anyone else, such as a member who followed a link,
 * that [title] isn't open to them.
 */
@Composable
internal fun AdminGate(
    title: StringResource,
    row: FamilyRow,
    navigator: ShellNavigator,
    authRepository: AuthRepository = koinInject(),
    content: @Composable () -> Unit,
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val viewer = (session as? SessionState.SignedIn)?.member ?: return
    if (row in familyRows(viewer)) {
        content()
    } else {
        NotOpenToViewer(title, row, viewer, navigator)
    }
}

@Composable
private fun NotOpenToViewer(
    title: StringResource,
    row: FamilyRow,
    viewer: SignedInMember,
    navigator: ShellNavigator,
    repository: AdminRepository = koinInject(),
) {
    val members by remember(repository) { repository.members }.collectAsStateWithLifecycle(LoadState.Loading)
    NotOpenContent(
        title = stringResource(title),
        row = row,
        viewer = viewer,
        members = (members as? LoadState.Content)?.data.orEmpty(),
        onGoToToday = { navigator.openLink("/") },
        onBack = navigator::back,
    )
}

/** Who sees the screen of [row], and whom of the [members] to ask, or what an admin who doesn't act as one yet has to do. */
@Composable
internal fun NotOpenContent(
    title: String,
    row: FamilyRow,
    viewer: SignedInMember,
    members: List<AdminMember>,
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
) {
    // Every Parent sees Members; the other screens are the admins'.
    val forParents = row == FamilyRow.Members
    val admin = adminToAsk(viewer, members)
    val text =
        when {
            forParents -> stringResource(Res.string.mobile_states_ask_parent)
            viewer.isAdmin -> unfinishedAdminText(viewer)
            admin != null -> stringResource(Res.string.mobile_states_ask_named, admin.displayName)
            else -> stringResource(Res.string.mobile_states_ask_admin)
        }
    NotAvailableScreen(
        title = title,
        heading = stringResource(if (forParents) Res.string.mobile_states_only_parents else Res.string.mobile_states_only_admins),
        text = text,
        onGoToToday = onGoToToday,
        onBack = onBack,
    )
}

@Composable
private fun unfinishedAdminText(viewer: SignedInMember): String =
    stringResource(
        when (viewer.secondStepBanner()) {
            SecondStepBanner.SaveRecoveryCodes -> Res.string.accounts_settings_mobile_recovery_codes_text
            else -> Res.string.accounts_settings_mobile_second_step_text
        },
    )
