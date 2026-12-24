package com.nothomealone.admin.members

import androidx.compose.runtime.Composable
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.untilText
import com.nothomealone.auth.MemberRole
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_invitations_send_again_action
import com.nothomealone.resources.accounts_members_mobile_emailed
import com.nothomealone.resources.accounts_members_mobile_invited_as_child
import com.nothomealone.resources.accounts_members_mobile_invited_as_parent
import com.nothomealone.resources.accounts_members_mobile_invited_by
import com.nothomealone.resources.accounts_members_mobile_invited_by_you
import com.nothomealone.resources.accounts_members_mobile_invited_on
import com.nothomealone.resources.accounts_members_mobile_not_emailed
import com.nothomealone.resources.accounts_members_mobile_only_link
import com.nothomealone.resources.accounts_members_mobile_only_link_text
import com.nothomealone.resources.accounts_members_mobile_only_once
import com.nothomealone.resources.accounts_members_mobile_take_back
import com.nothomealone.resources.accounts_members_mobile_take_back_act
import com.nothomealone.resources.accounts_members_mobile_take_back_text
import com.nothomealone.resources.accounts_members_mobile_take_back_title
import com.nothomealone.resources.accounts_members_mobile_works_until
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_link_2_off
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.ic_send
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.momentText
import com.nothomealone.settings.usedDayText
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.stringResource

/**
 * An open invitation: who made it, whom it was emailed to and how long it works. The wide button emails it again, with a
 * new link; one that was only a link can't be shown again, so there it is taken back.
 */
@Composable
internal fun invitationPanel(
    invitation: Invitation,
    uiState: MembersUiState,
    actions: MembersActions,
    clock: PhoneClock,
    onOpen: (MembersPanel?) -> Unit,
): DockPanel {
    val title = invitedAs(invitation.role)
    return DockPanel(
        key = "invitation-${invitation.id}",
        title = title,
        onClose = { onOpen(null) },
        row = {
            if (invitation.email != null) {
                SendAgainRow(
                    invitation = invitation,
                    uiState = uiState,
                    actions = actions,
                    onOpen = onOpen,
                    onOptions = closeThen { onOpen(MembersPanel.InvitationOptions(invitation.id)) },
                )
            } else {
                DockButtonRow(
                    text = stringResource(Res.string.accounts_members_mobile_take_back),
                    onClick = closeThen { actions.onRevoke(invitation) },
                    icon = Res.drawable.ic_link_2_off,
                    destructive = true,
                )
            }
        },
    ) {
        PanelTitle(title, supporting = invitedBy(invitation, uiState, clock))
        if (invitation.email != null) {
            DetailRow(
                text = invitation.email,
                icon = Res.drawable.ic_mail,
                supporting =
                    invitation.emailedAt?.let { stringResource(Res.string.accounts_members_mobile_emailed, momentText(it, clock)) }
                        ?: stringResource(Res.string.accounts_members_mobile_not_emailed),
            )
        } else {
            DetailRow(
                text = stringResource(Res.string.accounts_members_mobile_only_link),
                icon = Res.drawable.ic_link,
                supporting = stringResource(Res.string.accounts_members_mobile_only_link_text),
            )
        }
        DetailRow(
            text = stringResource(Res.string.accounts_members_mobile_works_until, untilText(invitation.expiresAt, clock)),
            icon = Res.drawable.ic_clock,
            supporting = stringResource(Res.string.accounts_members_mobile_only_once),
        )
    }
}

@Composable
private fun SendAgainRow(
    invitation: Invitation,
    uiState: MembersUiState,
    actions: MembersActions,
    onOpen: (MembersPanel?) -> Unit,
    onOptions: (() -> Unit)? = null,
) = DockButtonRow(
    text = stringResource(Res.string.accounts_members_invitations_send_again_action),
    onClick = {
        onOpen(null)
        actions.onSendAgain(invitation)
    },
    icon = Res.drawable.ic_send,
    onOptions = onOptions,
    busy = invitation.id in uiState.sending,
)

@Composable
internal fun invitationOptionsPanel(
    invitation: Invitation,
    uiState: MembersUiState,
    actions: MembersActions,
    onOpen: (MembersPanel?) -> Unit,
): DockPanel {
    val title = invitedAs(invitation.role)
    return DockPanel(
        key = "invitation-options",
        title = title,
        onClose = { onOpen(MembersPanel.OpenInvitation(invitation.id)) },
        row = { SendAgainRow(invitation, uiState, actions, onOpen) },
    ) {
        PanelTitle(title)
        val dock = LocalDockState.current
        OptionRow(
            text = stringResource(Res.string.accounts_members_mobile_take_back),
            icon = Res.drawable.ic_link_2_off,
            destructive = true,
            onClick = {
                dock.closeThen { actions.onRevoke(invitation) }
                // This panel's cross goes back to the invitation; the question takes the place of both.
                onOpen(null)
            },
        )
    }
}

@Composable
internal fun takeBackQuestion(actions: MembersActions): DockPanel =
    questionPanel(
        key = "take-back",
        title = stringResource(Res.string.accounts_members_mobile_take_back_title),
        text = stringResource(Res.string.accounts_members_mobile_take_back_text),
        act = stringResource(Res.string.accounts_members_mobile_take_back_act),
        onAct = actions.onRevokeConfirmed,
        onClose = actions.onRevokeDismissed,
    )

@Composable
private fun invitedAs(role: MemberRole): String =
    stringResource(
        when (role) {
            MemberRole.Parent -> Res.string.accounts_members_mobile_invited_as_parent
            MemberRole.Child -> Res.string.accounts_members_mobile_invited_as_child
        },
    )

/** Who made it and when; one whose maker was removed since says only when. */
@Composable
private fun invitedBy(
    invitation: Invitation,
    uiState: MembersUiState,
    clock: PhoneClock,
): String {
    val day = usedDayText(invitation.createdAt, clock)
    val maker = uiState.family.find { it.id == invitation.createdBy }
    return when {
        maker == null -> stringResource(Res.string.accounts_members_mobile_invited_on, day)
        maker.id == uiState.viewerId -> stringResource(Res.string.accounts_members_mobile_invited_by_you, day)
        else -> stringResource(Res.string.accounts_members_mobile_invited_by, maker.displayName, day)
    }
}
