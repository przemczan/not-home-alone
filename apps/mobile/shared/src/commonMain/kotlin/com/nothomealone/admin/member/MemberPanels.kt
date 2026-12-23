package com.nothomealone.admin.member

import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.key
import com.nothomealone.admin.MemberSection
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.issuedLinkPanel
import com.nothomealone.auth.MemberRole
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_admin_about
import com.nothomealone.resources.accounts_member_mobile_childs_permissions
import com.nothomealone.resources.accounts_member_mobile_disable
import com.nothomealone.resources.accounts_member_mobile_disable_about
import com.nothomealone.resources.accounts_member_mobile_enable
import com.nothomealone.resources.accounts_member_mobile_enable_about
import com.nothomealone.resources.accounts_member_mobile_make_admin
import com.nothomealone.resources.accounts_member_mobile_parents_permissions
import com.nothomealone.resources.accounts_member_mobile_remove
import com.nothomealone.resources.accounts_member_mobile_remove_option
import com.nothomealone.resources.accounts_member_mobile_remove_text
import com.nothomealone.resources.accounts_member_mobile_show_on_map
import com.nothomealone.resources.accounts_member_mobile_sign_out_everywhere
import com.nothomealone.resources.accounts_member_mobile_sign_out_text
import com.nothomealone.resources.accounts_member_mobile_sign_out_title
import com.nothomealone.resources.accounts_member_mobile_stop_admin
import com.nothomealone.resources.accounts_member_mobile_stop_admin_self
import com.nothomealone.resources.accounts_member_mobile_unlink
import com.nothomealone.resources.accounts_member_remove_confirm_title
import com.nothomealone.resources.accounts_member_sso_links_confirm_body
import com.nothomealone.resources.accounts_member_sso_links_confirm_title
import com.nothomealone.resources.accounts_member_unmark_self_confirm_body
import com.nothomealone.resources.accounts_member_unmark_self_confirm_title
import com.nothomealone.resources.accounts_profile_mobile_change_photo
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.ic_user_minus
import com.nothomealone.resources.ic_user_x
import com.nothomealone.settings.PhoneClock
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.stringResource

/** What the page itself has open in its dock; the forms, the questions and the new link are the ViewModel's. */
internal sealed interface MemberPanel {
    data object Options : MemberPanel

    data object Photo : MemberPanel

    /** Asks over [Photo], as the photo can't be brought back. */
    data object RemovePhoto : MemberPanel

    /** Opens over the profile's form, as [Colour] does, and returns to it. */
    data object Birthday : MemberPanel

    data object Colour : MemberPanel

    data class Permission(
        val moduleKey: String,
    ) : MemberPanel

    data object NewPassword : MemberPanel
}

/** The panel open, a new link before all else, once the member it is about has loaded. */
@Composable
internal fun memberPanel(
    uiState: MemberUiState,
    actions: MemberActions,
    open: MutableState<MemberPanel?>,
    clock: PhoneClock,
): DockPanel? {
    val member = uiState.loadedMember ?: return null
    val onClose = { open.value = null }
    // Fresh for each opening of the form, and kept while a picker is open over it.
    val formScroll = key(uiState.profileForm != null) { rememberScrollState() }
    uiState.issued?.let { issued ->
        return issuedLinkPanel(issued, clock, onShare = actions.onShareLink, onClose = { sayCopied ->
            onClose()
            actions.onIssuedClosed(sayCopied)
        })
    }
    uiState.confirming?.let { return memberQuestion(it, uiState, member.displayName, actions) }
    uiState.oneTimePassword?.let { return oneTimePasswordPanel(it, member.displayName, actions) }
    uiState.profileForm?.let { form ->
        return when (open.value) {
            MemberPanel.Birthday -> memberBirthdayPanel(form, clock, actions, onClose)
            MemberPanel.Colour -> memberColourPanel(uiState, member, form, actions, onClose)
            else -> editMemberPanel(form, member, formScroll, actions, onOpen = { open.value = it })
        }
    }
    return when (val panel = open.value) {
        MemberPanel.Options -> memberOptionsPanel(uiState, member, actions, open)
        MemberPanel.Photo -> memberPhotoPanel(uiState, member, actions, open)
        MemberPanel.RemovePhoto -> removeMemberPhotoPanel(member.displayName, actions, open)
        is MemberPanel.Permission -> permissionPanel(uiState, member, panel.moduleKey, actions, onClose)
        MemberPanel.NewPassword -> newPasswordPanel(uiState, member.displayName, actions, onClose)
        MemberPanel.Birthday, MemberPanel.Colour, null -> null
    }
}

/** Whether the dots have anything to open. */
internal fun hasOptions(
    uiState: MemberUiState,
    actions: MemberActions,
): Boolean = MemberSection.Access in uiState.sections || MemberSection.Profile in uiState.sections || offersMap(uiState, actions)

private fun offersMap(
    uiState: MemberUiState,
    actions: MemberActions,
): Boolean = actions.onShowOnMap != null && !uiState.isSelf

/** What an admin needs a few times a year, with removing the member last. */
@Composable
private fun memberOptionsPanel(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
    open: MutableState<MemberPanel?>,
): DockPanel {
    val thenClose = { act: () -> Unit ->
        open.value = null
        act()
    }
    return DockPanel(key = MemberPanel.Options, title = member.displayName, onClose = { open.value = null }) {
        PanelTitle(member.displayName)
        actions.onShowOnMap?.takeIf { !uiState.isSelf }?.let { onShow ->
            OptionRow(
                text = stringResource(Res.string.accounts_member_mobile_show_on_map),
                icon = Res.drawable.ic_map_pin,
                onClick = { thenClose(onShow) },
            )
        }
        if (MemberSection.Profile in uiState.sections) {
            OptionRow(
                text = stringResource(Res.string.accounts_profile_mobile_change_photo),
                icon = Res.drawable.ic_image,
                onClick = { open.value = MemberPanel.Photo },
            )
        }
        if (uiState.changesToUsual.isNotEmpty()) {
            OptionRow(
                text =
                    stringResource(
                        when (member.role) {
                            MemberRole.Parent -> Res.string.accounts_member_mobile_parents_permissions
                            MemberRole.Child -> Res.string.accounts_member_mobile_childs_permissions
                        },
                    ),
                icon = Res.drawable.ic_rotate_ccw,
                onClick = { thenClose(actions.onUsualPermissions) },
            )
        }
        if (uiState.marksAdmin) {
            OptionRow(
                text =
                    stringResource(
                        when {
                            uiState.isSelf -> Res.string.accounts_member_mobile_stop_admin_self
                            member.isAdmin -> Res.string.accounts_member_mobile_stop_admin
                            else -> Res.string.accounts_member_mobile_make_admin
                        },
                    ),
                icon = Res.drawable.ic_shield,
                supporting = stringResource(Res.string.accounts_member_mobile_admin_about),
                onClick = { thenClose(actions.onToggleAdmin) },
            )
        }
        if (uiState.manages) {
            val disabled = member.state == MemberState.Disabled
            OptionRow(
                text =
                    stringResource(
                        if (disabled) Res.string.accounts_member_mobile_enable else Res.string.accounts_member_mobile_disable,
                    ),
                icon = Res.drawable.ic_user_x,
                supporting =
                    stringResource(
                        if (disabled) Res.string.accounts_member_mobile_enable_about else Res.string.accounts_member_mobile_disable_about,
                    ),
                onClick = { thenClose(actions.onToggleDisabled) },
            )
            OptionRow(
                text = stringResource(Res.string.accounts_member_mobile_remove_option),
                icon = Res.drawable.ic_user_minus,
                destructive = true,
                onClick = { thenClose(actions.onRemove) },
            )
        }
    }
}

/** What can't be undone asks first; its button waits until the change is made. */
@Composable
private fun memberQuestion(
    confirmation: MemberConfirmation,
    uiState: MemberUiState,
    name: String,
    actions: MemberActions,
): DockPanel {
    val (title, text, act) =
        when (confirmation) {
            is MemberConfirmation.Unlink -> {
                val provider = confirmation.link.providerName
                Triple(
                    stringResource(Res.string.accounts_member_sso_links_confirm_title, name, provider),
                    stringResource(Res.string.accounts_member_sso_links_confirm_body, name),
                    stringResource(Res.string.accounts_member_mobile_unlink, provider),
                )
            }

            MemberConfirmation.EndSessions -> {
                Triple(
                    stringResource(Res.string.accounts_member_mobile_sign_out_title, name),
                    stringResource(Res.string.accounts_member_mobile_sign_out_text, name),
                    stringResource(Res.string.accounts_member_mobile_sign_out_everywhere),
                )
            }

            MemberConfirmation.Remove -> {
                Triple(
                    stringResource(Res.string.accounts_member_remove_confirm_title, name),
                    stringResource(Res.string.accounts_member_mobile_remove_text, name),
                    stringResource(Res.string.accounts_member_mobile_remove, name),
                )
            }

            MemberConfirmation.StopBeingAdmin -> {
                Triple(
                    stringResource(Res.string.accounts_member_unmark_self_confirm_title),
                    stringResource(Res.string.accounts_member_unmark_self_confirm_body),
                    stringResource(Res.string.accounts_member_mobile_stop_admin_self),
                )
            }
        }
    return questionPanel(
        key = confirmation,
        title = title,
        text = text,
        act = act,
        onAct = actions.onConfirmed,
        onClose = actions.onConfirmationDismissed,
        busy = confirmation.work in uiState.working,
    )
}
