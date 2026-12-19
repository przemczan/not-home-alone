package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_disable_action
import com.nothomealone.resources.accounts_member_disable_description
import com.nothomealone.resources.accounts_member_disable_title
import com.nothomealone.resources.accounts_member_enable_action
import com.nothomealone.resources.accounts_member_enable_description
import com.nothomealone.resources.accounts_member_enable_title
import com.nothomealone.resources.accounts_member_mark_action
import com.nothomealone.resources.accounts_member_mark_description
import com.nothomealone.resources.accounts_member_mark_title
import com.nothomealone.resources.accounts_member_remove_action
import com.nothomealone.resources.accounts_member_remove_description
import com.nothomealone.resources.accounts_member_remove_row_title
import com.nothomealone.resources.accounts_member_remove_zone
import com.nothomealone.resources.accounts_member_unmark_action
import com.nothomealone.resources.accounts_member_unmark_description
import com.nothomealone.resources.accounts_member_unmark_self_action
import com.nothomealone.resources.accounts_member_unmark_self_description
import com.nothomealone.resources.accounts_member_unmark_self_title
import com.nothomealone.resources.accounts_member_unmark_title
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * Access (designs 14.6 and 14.13): "Admin rights" where the viewer may mark admins, for an admin on their own row
 * "Stop being admin"; Disable or Enable and the danger zone's "Remove member" where the viewer manages the member.
 */
@Composable
internal fun AccessTab(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
) {
    RefreshableLists(onRefresh = actions.onRefresh) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(NhaSpacing.space4)
                    .testTag("member-access"),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            if (uiState.marksAdmin) AdminCard(uiState, member, actions)
            if (uiState.manages) {
                val disabled = member.state == MemberState.Disabled
                ActionCard(
                    title =
                        stringResource(
                            if (disabled) Res.string.accounts_member_enable_title else Res.string.accounts_member_disable_title,
                        ),
                    description =
                        stringResource(
                            if (disabled) Res.string.accounts_member_enable_description else Res.string.accounts_member_disable_description,
                        ),
                    action =
                        stringResource(
                            if (disabled) Res.string.accounts_member_enable_action else Res.string.accounts_member_disable_action,
                        ),
                    working = MemberWork.Disabled in uiState.working,
                    onClick = actions.onToggleDisabled,
                    tag = "member-disable",
                )
                Text(
                    text = stringResource(Res.string.accounts_member_remove_zone).uppercase(),
                    style = NhaTheme.typography.overline,
                    color = NhaTheme.colors.destructiveText,
                )
                ActionCard(
                    title = stringResource(Res.string.accounts_member_remove_row_title),
                    description = stringResource(Res.string.accounts_member_remove_description),
                    action = stringResource(Res.string.accounts_member_remove_action),
                    working = MemberWork.Remove in uiState.working,
                    onClick = actions.onRemove,
                    tag = "member-remove",
                    variant = ButtonVariant.Danger,
                )
            }
        }
    }
}

@Composable
private fun AdminCard(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
) {
    val working = MemberWork.Admin in uiState.working
    when {
        uiState.isSelf -> {
            ActionCard(
                title = stringResource(Res.string.accounts_member_unmark_self_title),
                description = stringResource(Res.string.accounts_member_unmark_self_description),
                action = stringResource(Res.string.accounts_member_unmark_self_action),
                working = working,
                onClick = actions.onToggleAdmin,
                tag = "member-admin",
            )
        }

        member.isAdmin -> {
            ActionCard(
                title = stringResource(Res.string.accounts_member_unmark_title),
                description = stringResource(Res.string.accounts_member_unmark_description, member.displayName),
                action = stringResource(Res.string.accounts_member_unmark_action),
                working = working,
                onClick = actions.onToggleAdmin,
                tag = "member-admin",
            )
        }

        else -> {
            ActionCard(
                title = stringResource(Res.string.accounts_member_mark_title),
                description = stringResource(Res.string.accounts_member_mark_description),
                action = stringResource(Res.string.accounts_member_mark_action),
                working = working,
                onClick = actions.onToggleAdmin,
                tag = "member-admin",
            )
        }
    }
}

/** A titled card saying what its one button does, as the web's member sections. */
@Composable
internal fun ActionCard(
    title: String,
    description: String,
    action: String,
    working: Boolean,
    onClick: () -> Unit,
    tag: String,
    variant: ButtonVariant = ButtonVariant.Secondary,
) {
    Card(modifier = Modifier.fillMaxWidth().testTag(tag)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            Text(text = title, style = NhaTheme.typography.cardTitle, color = NhaTheme.colors.foreground)
            Text(text = description, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
            Button(
                text = action,
                onClick = onClick,
                variant = variant,
                loading = working,
                modifier = Modifier.testTag("$tag-action"),
            )
        }
    }
}
