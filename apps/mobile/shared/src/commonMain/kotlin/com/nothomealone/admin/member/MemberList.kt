package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.nothomealone.admin.MemberSection
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.modules.moduleLabel
import com.nothomealone.admin.modules.moduleName
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.profile.birthdayText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_member_mobile_disabled_text
import com.nothomealone.resources.accounts_member_mobile_disabled_title
import com.nothomealone.resources.accounts_member_mobile_linked_not_loaded
import com.nothomealone.resources.accounts_member_mobile_linked_sign_in
import com.nothomealone.resources.accounts_member_mobile_may_do
import com.nothomealone.resources.accounts_member_mobile_new_password
import com.nothomealone.resources.accounts_member_mobile_new_password_supporting
import com.nothomealone.resources.accounts_member_mobile_permissions_not_loaded
import com.nothomealone.resources.accounts_member_mobile_sign_out_everywhere
import com.nothomealone.resources.accounts_member_mobile_sign_out_everywhere_supporting
import com.nothomealone.resources.accounts_member_nothing_for_self
import com.nothomealone.resources.accounts_member_nothing_to_manage
import com.nothomealone.resources.accounts_member_tabs_profile
import com.nothomealone.resources.accounts_member_tabs_sign_in
import com.nothomealone.resources.accounts_members_mobile_tap_to_try_again
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_mobile_birthday_not_set
import com.nothomealone.resources.ic_at_sign
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_key_round
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.ic_user_x
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** The member's profile, what they may do in each module and how they sign in, only what the viewer may act in opening. */
@Composable
internal fun MemberList(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
    padding: PaddingValues,
    childSettings: (@Composable () -> Unit)?,
    onOpen: (MemberPanel) -> Unit,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        if (uiState.manages && member.state == MemberState.Disabled) {
            WarningRow(
                title = stringResource(Res.string.accounts_member_mobile_disabled_title),
                text = stringResource(Res.string.accounts_member_mobile_disabled_text, member.displayName),
                icon = Res.drawable.ic_user_x,
                onClick = actions.onToggleDisabled,
            )
        }
        ProfileRows(member, onEdit = actions.onEdit.takeIf { MemberSection.Profile in uiState.sections })
        childSettings?.invoke()
        if (MemberSection.Permissions in uiState.sections) PermissionRows(uiState, member, actions, onOpen)
        if (MemberSection.SignIn in uiState.sections) SignInRows(uiState, actions, onOpen)
        uiState.pointer?.let { pointer ->
            PanelText(
                text =
                    stringResource(
                        when (pointer) {
                            MemberPointer.OwnAccount -> Res.string.accounts_member_nothing_for_self
                            MemberPointer.NothingToChange -> Res.string.accounts_member_nothing_to_manage
                        },
                    ),
                modifier = Modifier.padding(top = NhaSpacing.space3),
            )
        }
    }
}

@Composable
private fun ProfileRows(
    member: AdminMember,
    onEdit: (() -> Unit)?,
) {
    SectionTitle(stringResource(Res.string.accounts_member_tabs_profile))
    MemberRow(
        text = stringResource(Res.string.accounts_profile_birthday_label),
        icon = Res.drawable.ic_cake,
        value = member.birthday?.let { birthdayText(it) } ?: stringResource(Res.string.accounts_profile_mobile_birthday_not_set),
        onClick = onEdit,
    )
    MemberRow(
        text = stringResource(Res.string.accounts_fields_username),
        icon = Res.drawable.ic_at_sign,
        value = member.username,
        onClick = onEdit,
    )
}

/** Each module that is on, with what the member may do in it; left out while there is none. */
@Composable
private fun PermissionRows(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
    onOpen: (MemberPanel) -> Unit,
) {
    val permissions = uiState.permissions
    if (permissions is LoadState.Content && permissions.data.isEmpty()) return
    SectionTitle(stringResource(Res.string.accounts_member_mobile_may_do, member.displayName))
    when (permissions) {
        LoadState.Loading -> {
            PartLoading()
        }

        is LoadState.Error -> {
            NotLoadedRow(stringResource(Res.string.accounts_member_mobile_permissions_not_loaded), Res.drawable.ic_shield, actions)
        }

        is LoadState.Content -> {
            permissions.data.forEach { permission ->
                MemberRow(
                    text = moduleName(permission.moduleKey),
                    icon = moduleLabel(permission.moduleKey).icon,
                    value = permissionName(permission.permission),
                    onClick = { onOpen(MemberPanel.Permission(permission.moduleKey)) },
                )
            }
        }
    }
}

@Composable
private fun SignInRows(
    uiState: MemberUiState,
    actions: MemberActions,
    onOpen: (MemberPanel) -> Unit,
) {
    SectionTitle(stringResource(Res.string.accounts_member_tabs_sign_in))
    MemberRow(
        text = stringResource(Res.string.accounts_member_mobile_new_password),
        icon = Res.drawable.ic_key_round,
        supporting = stringResource(Res.string.accounts_member_mobile_new_password_supporting),
        onClick = { onOpen(MemberPanel.NewPassword) },
    )
    MemberRow(
        text = stringResource(Res.string.accounts_member_mobile_sign_out_everywhere),
        icon = Res.drawable.ic_log_out,
        supporting = stringResource(Res.string.accounts_member_mobile_sign_out_everywhere_supporting),
        onClick = actions.onEndSessions,
    )
    when (val links = uiState.ssoLinks) {
        LoadState.Loading -> {
        }

        is LoadState.Error -> {
            NotLoadedRow(stringResource(Res.string.accounts_member_mobile_linked_not_loaded), Res.drawable.ic_link, actions)
        }

        is LoadState.Content -> {
            links.data.forEach { link ->
                MemberRow(
                    text = link.providerName,
                    icon = Res.drawable.ic_link,
                    supporting =
                        listOfNotNull(
                            stringResource(Res.string.accounts_member_mobile_linked_sign_in),
                            link.email,
                        ).joinToString(" · "),
                    onClick = { actions.onUnlink(link) },
                )
            }
        }
    }
}

/** A row that opens from the dock, with what is set now at its end. */
@Composable
private fun MemberRow(
    text: String,
    icon: DrawableResource,
    onClick: (() -> Unit)?,
    supporting: String? = null,
    value: String? = null,
) = SettingRow(
    text = text,
    lead = { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) },
    supporting = supporting,
    value = value,
    onClick = onClick,
)

/** In the place of what couldn't be loaded; a tap loads it again. */
@Composable
private fun NotLoadedRow(
    text: String,
    icon: DrawableResource,
    actions: MemberActions,
) {
    val scope = rememberCoroutineScope()
    ScreenRow(
        title = text,
        supporting = stringResource(Res.string.accounts_members_mobile_tap_to_try_again),
        lead = { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) },
        wrap = largeText,
        onClick = { scope.launch { actions.onRefresh() } },
    )
}
