package com.nothomealone.admin.members

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.admin.IssuedLinkSheet
import com.nothomealone.admin.MemberRoute
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.roleName
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.platform.TextSharer
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_admin
import com.nothomealone.resources.accounts_member_remove_done
import com.nothomealone.resources.accounts_members_add_action
import com.nothomealone.resources.accounts_members_confirm_cancel
import com.nothomealone.resources.accounts_members_invitations_emailing_sent
import com.nothomealone.resources.accounts_members_invitations_load_failed
import com.nothomealone.resources.accounts_members_invitations_loading
import com.nothomealone.resources.accounts_members_invitations_revoke_body
import com.nothomealone.resources.accounts_members_invitations_revoke_confirm
import com.nothomealone.resources.accounts_members_invitations_revoke_done
import com.nothomealone.resources.accounts_members_invitations_revoke_gone
import com.nothomealone.resources.accounts_members_invitations_revoke_title
import com.nothomealone.resources.accounts_members_invitations_send_again_email_not_set
import com.nothomealone.resources.accounts_members_invitations_send_again_no_email
import com.nothomealone.resources.accounts_members_load_failed
import com.nothomealone.resources.accounts_members_loading
import com.nothomealone.resources.accounts_members_only_you_body
import com.nothomealone.resources.accounts_members_only_you_title
import com.nothomealone.resources.accounts_members_state_disabled
import com.nothomealone.resources.accounts_members_state_setup_pending
import com.nothomealone.resources.accounts_members_tabs_invitations
import com.nothomealone.resources.accounts_members_tabs_members
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.accounts_members_you
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_user_plus
import com.nothomealone.resources.ic_users
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Fab
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Members (designs 14.1–14.3, 14.9–14.11 and 14.15), pushed from Settings › Members: [MembersContent] wired to
 * [viewModel], its notices shown as snackbars. It loads again each time it comes back to the front, as from a
 * member's page. Whoever may not see it gets 11.14 from the screen that pushes it.
 */
@Composable
fun MembersScreen(
    navigator: ShellNavigator,
    viewModel: MembersViewModel = koinViewModel(),
    textSharer: TextSharer = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice)) }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    MembersContent(
        uiState = uiState,
        snackbar = snackbar,
        textSharer = textSharer,
        actions =
            remember(viewModel, navigator) {
                MembersActions(
                    onBack = navigator::back,
                    onRefresh = viewModel::refresh,
                    onRefreshInvitations = viewModel::refreshInvitations,
                    onTabChosen = viewModel::onTabChosen,
                    onOpenMember = { member -> navigator.push(MemberRoute(member.id, fromMembers = true)) },
                    onAddMember = viewModel::onAddMember,
                    onSendAgain = viewModel::onSendAgain,
                    onRevoke = viewModel::onRevoke,
                    onRevokeConfirmed = viewModel::onRevokeConfirmed,
                    onRevokeDismissed = viewModel::onRevokeDismissed,
                    onIssuedDone = viewModel::onIssuedDone,
                    addMember =
                        AddMemberActions(
                            onChange = viewModel::onAddFormChanged,
                            onSubmit = viewModel::onAddSubmitted,
                            onDismissed = viewModel::onAddDismissed,
                        ),
                )
            },
    )
}

private suspend fun noticeText(notice: MembersNotice): String =
    when (notice) {
        is MembersNotice.Sent -> {
            getString(Res.string.accounts_members_invitations_emailing_sent, notice.email)
        }

        MembersNotice.EmailNotSet -> {
            getString(Res.string.accounts_members_invitations_send_again_email_not_set)
        }

        MembersNotice.NoEmail -> {
            getString(Res.string.accounts_members_invitations_send_again_no_email)
        }

        MembersNotice.InvitationGone -> {
            getString(Res.string.accounts_members_invitations_revoke_gone)
        }

        MembersNotice.Revoked -> {
            getString(Res.string.accounts_members_invitations_revoke_done)
        }

        is MembersNotice.Removed -> {
            getString(Res.string.accounts_member_remove_done, notice.name)
        }

        is MembersNotice.Failed -> {
            getString(if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable)
        }
    }

/** What the screen's controls do: [MembersScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class MembersActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onRefreshInvitations: suspend () -> Unit = {},
    val onTabChosen: (MembersTab) -> Unit = {},
    val onOpenMember: (AdminMember) -> Unit = {},
    /** "Add member", or with a way, the empty state's "Invite with a link". */
    val onAddMember: (AddWay?) -> Unit = {},
    val onSendAgain: (Invitation) -> Unit = {},
    val onRevoke: (Invitation) -> Unit = {},
    val onRevokeConfirmed: () -> Unit = {},
    val onRevokeDismissed: () -> Unit = {},
    val onIssuedDone: () -> Unit = {},
    val addMember: AddMemberActions = AddMemberActions(),
)

/**
 * Members as drawn from [uiState]: the top bar, an admin's Members and Invitations chips once the list loads,
 * the tab's list or its state, the "Add member" button unless an empty state offers it, and over them the add
 * sheet (14.2), the link made (14.9) and the revoke dialog. [timeZone] dates the invitations and links.
 */
@Composable
internal fun MembersContent(
    uiState: MembersUiState,
    actions: MembersActions,
    snackbar: SnackbarHostState,
    textSharer: TextSharer,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.accounts_members_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        if (uiState.showsChips) TabChips(uiState = uiState, onTabChosen = actions.onTabChosen)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val navigationBarRoom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
            val bottomRoom = (if (uiState.showsFab) FAB_ROOM else NhaSpacing.space4) + navigationBarRoom
            when (uiState.shownTab) {
                MembersTab.Members -> MembersTabContent(uiState, actions, bottomRoom, timeZone)
                MembersTab.Invitations -> InvitationsTabContent(uiState, actions, bottomRoom, timeZone)
            }
            if (uiState.showsFab) {
                // The button moves up over a snackbar, so it stays in reach (design 11.11).
                val lift by animateDpAsState(
                    targetValue = if (snackbar.currentSnackbar != null) SNACKBAR_ROOM else 0.dp,
                    animationSpec = if (NhaTheme.reducedMotion) snap() else tween(NhaDuration.durationBase, easing = NhaEasing.easeOut),
                )
                Fab(
                    icon = Res.drawable.ic_user_plus,
                    contentDescription = stringResource(Res.string.accounts_members_add_action),
                    onClick = { actions.onAddMember(null) },
                    modifier =
                        Modifier
                            .align(Alignment.BottomEnd)
                            .padding(bottom = lift + navigationBarRoom)
                            .padding(NhaSpacing.space4)
                            .testTag("members-fab"),
                )
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    Dialog(
        visible = uiState.confirmingRevoke != null,
        title = stringResource(Res.string.accounts_members_invitations_revoke_title),
        text = stringResource(Res.string.accounts_members_invitations_revoke_body),
        confirm = DialogAction(stringResource(Res.string.accounts_members_invitations_revoke_confirm), actions.onRevokeConfirmed),
        dismiss = DialogAction(stringResource(Res.string.accounts_members_confirm_cancel), actions.onRevokeDismissed),
        destructive = true,
    )
    AddMemberSheet(form = uiState.addForm, familyLanguage = uiState.familyLanguage, actions = actions.addMember)
    IssuedLinkSheet(shown = uiState.issued, textSharer = textSharer, onDone = actions.onIssuedDone, timeZone = timeZone)
}

/** Members and Invitations, as radio chips; Invitations with how many are open. */
@Composable
private fun TabChips(
    uiState: MembersUiState,
    onTabChosen: (MembersTab) -> Unit,
) {
    val open = uiState.openInvitations ?: 0
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4).testTag("members-tabs"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Chip(
            text = stringResource(Res.string.accounts_members_tabs_members),
            selected = uiState.shownTab == MembersTab.Members,
            onSelectedChange = { onTabChosen(MembersTab.Members) },
            modifier = Modifier.testTag("members-tab-members"),
        )
        Chip(
            text = stringResource(Res.string.accounts_members_tabs_invitations),
            selected = uiState.shownTab == MembersTab.Invitations,
            onSelectedChange = { onTabChosen(MembersTab.Invitations) },
            trailing = if (open > 0) ({ Count(open) }) else null,
            modifier = Modifier.testTag("members-tab-invitations"),
        )
    }
}

@Composable
private fun MembersTabContent(
    uiState: MembersUiState,
    actions: MembersActions,
    bottomRoom: Dp,
    timeZone: TimeZone,
) {
    ScreenState(
        state = uiState.members,
        errorTitle = stringResource(Res.string.accounts_members_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { MembersSkeleton(stringResource(Res.string.accounts_members_loading)) },
        timeZone = timeZone,
    ) { members ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            LazyColumn(
                modifier = Modifier.fillMaxSize().testTag("members-list"),
                contentPadding = PaddingValues(top = NhaSpacing.space2, bottom = bottomRoom),
            ) {
                items(members, key = { it.id }) { member ->
                    MemberRow(member = member, isYou = member.id == uiState.viewerId, onClick = { actions.onOpenMember(member) })
                }
                if (uiState.onlyYou) {
                    item(key = "only-you") {
                        EmptyState(
                            icon = Res.drawable.ic_users,
                            title = stringResource(Res.string.accounts_members_only_you_title),
                            text = stringResource(Res.string.accounts_members_only_you_body),
                            modifier = Modifier.fillMaxWidth().testTag("members-only-you"),
                            action =
                                if (uiState.addChoices.any) {
                                    {
                                        Button(
                                            text = stringResource(Res.string.accounts_members_add_action),
                                            onClick = { actions.onAddMember(null) },
                                            leadingIcon = Res.drawable.ic_user_plus,
                                        )
                                    }
                                } else {
                                    null
                                },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun InvitationsTabContent(
    uiState: MembersUiState,
    actions: MembersActions,
    bottomRoom: Dp,
    timeZone: TimeZone,
) {
    val members = (uiState.members as? LoadState.Content)?.data.orEmpty()
    ScreenState(
        state = uiState.invitations ?: LoadState.Loading,
        errorTitle = stringResource(Res.string.accounts_members_invitations_load_failed),
        onRetry = actions.onRefreshInvitations,
        skeleton = { MembersSkeleton(stringResource(Res.string.accounts_members_invitations_loading)) },
        isEmpty = { it.isEmpty() },
        empty = { NoInvitations(actions) },
        timeZone = timeZone,
    ) { invitations ->
        InvitationsList(
            invitations = invitations,
            members = members,
            sending = uiState.sending,
            actions = actions,
            bottomRoom = bottomRoom,
            timeZone = timeZone,
        )
    }
}

/**
 * One member: their picture, their name with "You" on the viewer's own row, their username, and the badges:
 * Parent or Child, Admin, and Set-up pending or Disabled when the account is in that state. A disabled
 * member's name is muted. The row opens the member.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MemberRow(
    member: AdminMember,
    isYou: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space18)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent)
                .testTag("member-${member.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Avatar(name = member.displayName, color = memberColor(member.colour), photoUrl = member.avatarUrl)
            Column(modifier = Modifier.weight(1f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = member.displayName,
                        style = NhaTheme.typography.body,
                        color = if (member.state == MemberState.Disabled) colors.mutedForeground else colors.foreground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (isYou) {
                        Text(
                            text = stringResource(Res.string.accounts_members_you),
                            style = NhaTheme.typography.bodySm,
                            color = colors.subtleForeground,
                        )
                    }
                }
                Text(
                    text = "@${member.username}",
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            // Badges that don't fit wrap under each other, so a long name keeps its room.
            FlowRow(
                modifier = Modifier.widthIn(max = BADGES_MAX_WIDTH),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1, Alignment.End),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            ) {
                Badge(text = roleName(member.role))
                if (member.isAdmin) Badge(text = stringResource(Res.string.accounts_admin), tone = BadgeTone.Accent)
                when (member.state) {
                    MemberState.SetupPending -> {
                        Badge(text = stringResource(Res.string.accounts_members_state_setup_pending), tone = BadgeTone.Warning)
                    }

                    MemberState.Disabled -> {
                        Badge(text = stringResource(Res.string.accounts_members_state_disabled), tone = BadgeTone.Danger)
                    }

                    MemberState.Active, MemberState.Removed -> {}
                }
            }
        }
    }
}

/** Rows of an avatar and two lines, while the list first loads (design 11.1). */
@Composable
private fun MembersSkeleton(contentDescription: String) {
    SkeletonGroup(contentDescription = contentDescription) {
        Column(modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space2)) {
            repeat(SKELETON_ROWS) {
                Row(
                    modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space18).padding(horizontal = NhaSpacing.space4),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space10), shape = CircleShape)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth(USERNAME_WIDTH).height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 4
private const val NAME_WIDTH = 0.5f
private const val USERNAME_WIDTH = 0.3f
private val SNACKBAR_ROOM = 64.dp
private val FAB_ROOM = 88.dp
private val BADGES_MAX_WIDTH = 160.dp
