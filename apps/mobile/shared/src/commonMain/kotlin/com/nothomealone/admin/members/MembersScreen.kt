package com.nothomealone.admin.members

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.FamilySettingsRoute
import com.nothomealone.admin.MemberRoute
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.Invitation
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.TextSharer
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_add_title
import com.nothomealone.resources.accounts_members_mobile_count
import com.nothomealone.resources.accounts_members_mobile_find
import com.nothomealone.resources.accounts_members_mobile_getting
import com.nothomealone.resources.accounts_members_mobile_invitation_count
import com.nothomealone.resources.accounts_members_mobile_offline_field
import com.nothomealone.resources.accounts_members_mobile_sending
import com.nothomealone.resources.accounts_members_only_you_title
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.settings.PhoneClock
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Members, a main screen in More: [MembersContent] wired to [viewModel], its notices shown as snackbars. It loads
 * again each time it comes back to the front, as from a member's page. Whoever may not see it is told so by the
 * screen that opens it.
 */
@Composable
fun MembersScreen(
    navigator: ShellNavigator,
    viewModel: MembersViewModel = koinViewModel(),
    textSharer: TextSharer = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val environment = rememberResourceEnvironment()

    LaunchedEffect(viewModel, environment) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice).resolve(environment)) }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    val scope = rememberCoroutineScope()
    MembersContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            MembersActions(
                onRefresh = viewModel::refresh,
                onRefreshInvitations = { scope.launch { viewModel.refreshInvitations() } },
                onOpenMember = { member -> navigator.push(MemberRoute(member.id, fromMembers = true)) },
                onOpenProfile = viewModel.profileRoute?.let { route -> { navigator.push(route) } },
                onOpenFamily = { navigator.push(FamilySettingsRoute) },
                onAddMember = viewModel::onAddMember,
                onAddNamed = viewModel::onAddNamed,
                onAddChanged = viewModel::onAddFormChanged,
                onAddSubmitted = viewModel::onAddSubmitted,
                onAddDismissed = viewModel::onAddDismissed,
                onSendAgain = viewModel::onSendAgain,
                onRevoke = viewModel::onRevoke,
                onRevokeConfirmed = viewModel::onRevokeConfirmed,
                onRevokeDismissed = viewModel::onRevokeDismissed,
                onShareLink = { textSharer.share(it) },
                onIssuedClosed = viewModel::onIssuedClosed,
            ),
    )
}

/** What the screen's controls do: [MembersScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class MembersActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onRefreshInvitations: () -> Unit = {},
    val onOpenMember: (AdminMember) -> Unit = {},
    /** Opens the viewer's own profile; null when the shell has none. */
    val onOpenProfile: (() -> Unit)? = {},
    val onOpenFamily: () -> Unit = {},
    val onAddMember: () -> Unit = {},
    /** Adds someone by the name typed in the dock. */
    val onAddNamed: (String) -> Unit = {},
    val onAddChanged: ((AddMemberForm) -> AddMemberForm) -> Unit = {},
    val onAddSubmitted: () -> Unit = {},
    val onAddDismissed: () -> Unit = {},
    val onSendAgain: (Invitation) -> Unit = {},
    /** Takes an invitation back: asks first. */
    val onRevoke: (Invitation) -> Unit = {},
    val onRevokeConfirmed: () -> Unit = {},
    val onRevokeDismissed: () -> Unit = {},
    val onShareLink: (String) -> Unit = {},
    val onIssuedClosed: (sayCopied: Boolean) -> Unit = {},
)

/**
 * Members as drawn from [uiState]: the family, and for an admin who has been invited. A member opens their page, the
 * viewer their own profile, an invitation opens from the dock, whose field finds a member or adds one by name.
 */
@Composable
internal fun MembersContent(
    uiState: MembersUiState,
    actions: MembersActions,
    snackbar: SnackbarHostState,
    clock: PhoneClock = PhoneClock(),
) {
    var opened by remember { mutableStateOf<MembersPanel?>(null) }
    val find = rememberFindText()
    val onOpen: (MembersItem) -> Unit = { item ->
        when (item) {
            is MembersItem.Person -> {
                if (item.member.id != uiState.viewerId) actions.onOpenMember(item.member) else actions.onOpenProfile?.invoke()
            }

            is MembersItem.Invited -> {
                opened = MembersPanel.OpenInvitation(item.invitation.id)
            }

            MembersItem.InvitationsFailed -> {
                actions.onRefreshInvitations()
            }
        }
    }
    ScreenLayout(
        title = stringResource(Res.string.accounts_members_title),
        status = membersStatus(uiState, clock),
        dock = { dock ->
            MainScreenDock(
                state = dock,
                snackbar = snackbar,
                panel =
                    screenPanel {
                        membersPanel(uiState, opened, actions, clock, onOpen = { opened = it })
                            ?: if (find.open && uiState.members is LoadState.Content) {
                                foundMembersPanel(find, uiState, clock, onPick = onOpen, onAdd = actions.onAddNamed)
                            } else {
                                null
                            }
                    },
            ) { MembersDockRow(uiState, find, actions, onOptions = { opened = MembersPanel.Options }) }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { MembersList(uiState, clock, padding, onOpen) }
    }
}

@Composable
private fun membersStatus(
    uiState: MembersUiState,
    clock: PhoneClock,
): ScreenStatus =
    if (uiState.sending.isNotEmpty()) {
        ScreenStatus(stringResource(Res.string.accounts_members_mobile_sending))
    } else {
        loadedStatus(uiState.loaded, uiState.offline, clock.zone, Res.string.accounts_members_mobile_getting) {
            val members = uiState.family.size
            val invitations = uiState.openInvitations.size
            ScreenStatus(
                listOfNotNull(
                    if (uiState.onlyYou) {
                        stringResource(Res.string.accounts_members_only_you_title)
                    } else {
                        pluralStringResource(Res.plurals.accounts_members_mobile_count, members, members)
                    },
                    if (invitations > 0) {
                        pluralStringResource(Res.plurals.accounts_members_mobile_invitation_count, invitations, invitations)
                    } else {
                        null
                    },
                ).joinToString(" · "),
            )
        }
    }

/** The field finds a member or adds one by the name typed; the plus opens the whole form. */
@Composable
private fun MembersDockRow(
    uiState: MembersUiState,
    find: FindText,
    actions: MembersActions,
    onOptions: () -> Unit,
) {
    if (uiState.members is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
        return
    }
    val add = stringResource(Res.string.accounts_members_add_title)
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder =
            when {
                uiState.offline -> stringResource(Res.string.accounts_members_mobile_offline_field)
                uiState.onlyYou -> add
                else -> stringResource(Res.string.accounts_members_mobile_find)
            },
        sendLabel = add,
        onSend = actions.onAddNamed,
        onOptions = onOptions,
        fullForm = DockAction(add, onClick = actions.onAddMember),
        enabled = !uiState.offline,
        maxLength = AddMemberForm.DISPLAY_NAME_MAX_LENGTH,
    )
}
