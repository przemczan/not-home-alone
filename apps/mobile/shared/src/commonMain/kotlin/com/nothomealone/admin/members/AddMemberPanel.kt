package com.nothomealone.admin.members

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.admin.data.INVITATION_LIFETIMES_IN_DAYS
import com.nothomealone.admin.roleName
import com.nothomealone.auth.MemberRole
import com.nothomealone.language.appLanguages
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_members_add_forbidden
import com.nothomealone.resources.accounts_members_add_title
import com.nothomealone.resources.accounts_members_invitations_days
import com.nothomealone.resources.accounts_members_invitations_email_invalid
import com.nothomealone.resources.accounts_members_invitations_forbidden
import com.nothomealone.resources.accounts_members_invitations_language
import com.nothomealone.resources.accounts_members_mobile_account_hint
import com.nothomealone.resources.accounts_members_mobile_add_child
import com.nothomealone.resources.accounts_members_mobile_add_child_title
import com.nothomealone.resources.accounts_members_mobile_add_member
import com.nothomealone.resources.accounts_members_mobile_email
import com.nothomealone.resources.accounts_members_mobile_email_placeholder
import com.nothomealone.resources.accounts_members_mobile_for_signing_in
import com.nothomealone.resources.accounts_members_mobile_joins_as
import com.nothomealone.resources.accounts_members_mobile_link_hint
import com.nothomealone.resources.accounts_members_mobile_link_works_for
import com.nothomealone.resources.accounts_members_mobile_make_account
import com.nothomealone.resources.accounts_members_mobile_make_link
import com.nothomealone.resources.accounts_members_mobile_name
import com.nothomealone.resources.accounts_members_mobile_only_admin_adds_parent
import com.nothomealone.resources.accounts_members_mobile_optional
import com.nothomealone.resources.accounts_members_mobile_send_link
import com.nothomealone.resources.accounts_members_mobile_username_taken
import com.nothomealone.resources.accounts_validation_display_name
import com.nothomealone.resources.accounts_validation_username
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_mail
import com.nothomealone.settings.failureText
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.rememberHeldTextFieldState
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The form that adds a member, in one of the ways [AddMemberForm.choices] offers: a link they join with, or an account
 * made for them. A Parent who isn't an admin only makes a Child's account. What is wrong shows under its field.
 */
@Composable
internal fun addMemberPanel(
    form: AddMemberForm,
    familyLanguage: String?,
    actions: MembersActions,
): DockPanel {
    val opened = remember { form }
    val title =
        stringResource(if (form.childOnly) Res.string.accounts_members_mobile_add_child_title else Res.string.accounts_members_add_title)
    return DockPanel(
        key = "add-member",
        title = title,
        onClose = actions.onAddDismissed,
        hasUnsavedChanges = form.changedSince(opened) && !form.submitting,
        row = {
            DockButtonRow(
                text = stringResource(submitText(form)),
                onClick = actions.onAddSubmitted,
                icon = Res.drawable.ic_link.takeIf { form.way == AddWay.Invite },
                busy = form.submitting,
            )
        },
    ) {
        PanelTitle(
            title,
            supporting = if (form.childOnly) stringResource(Res.string.accounts_members_mobile_only_admin_adds_parent) else null,
        )
        if (form.choices.invite && form.choices.createRoles.isNotEmpty()) WayPicker(form, actions.onAddChanged)
        when (form.way) {
            AddWay.Invite -> InviteFields(form, familyLanguage, actions)
            AddWay.Create -> AccountFields(form, actions)
        }
        form.error?.let { PanelError(stringResource(errorText(it))) }
    }
}

private fun submitText(form: AddMemberForm): StringResource =
    when {
        form.way == AddWay.Invite -> Res.string.accounts_members_mobile_make_link
        form.childOnly -> Res.string.accounts_members_mobile_add_child
        else -> Res.string.accounts_members_mobile_add_member
    }

@Composable
private fun WayPicker(
    form: AddMemberForm,
    onChange: ((AddMemberForm) -> AddMemberForm) -> Unit,
) {
    val sendLink = stringResource(Res.string.accounts_members_mobile_send_link)
    val makeAccount = stringResource(Res.string.accounts_members_mobile_make_account)
    SegmentedControl(
        options = AddWay.entries,
        selected = form.way,
        onSelectedChange = { way -> onChange { it.copy(way = way, error = null) } },
        optionLabel = { if (it == AddWay.Invite) sendLink else makeAccount },
        enabled = !form.submitting,
    )
}

@Composable
private fun InviteFields(
    form: AddMemberForm,
    familyLanguage: String?,
    actions: MembersActions,
) {
    val onChange = actions.onAddChanged
    RolePicker(form.inviteRole, enabled = !form.submitting) { role -> onChange { it.copy(inviteRole = role) } }
    PanelLabel(stringResource(Res.string.accounts_members_mobile_link_works_for))
    ChipGroup {
        INVITATION_LIFETIMES_IN_DAYS.forEach { days ->
            ChoiceChip(
                text = pluralStringResource(Res.plurals.accounts_members_invitations_days, days, days),
                selected = days == form.lifetimeInDays,
                onSelectedChange = { onChange { it.copy(lifetimeInDays = days) } },
                onlyOne = true,
                enabled = !form.submitting,
            )
        }
    }
    val label = stringResource(Res.string.accounts_members_mobile_email)
    PanelLabel(label, value = stringResource(Res.string.accounts_members_mobile_optional))
    LineField(
        state = rememberHeldTextFieldState(form.email) { text -> onChange { it.copy(email = text) } },
        label = label,
        kind = LineFieldKind.Email,
        placeholder = stringResource(Res.string.accounts_members_mobile_email_placeholder),
        icon = Res.drawable.ic_mail,
        error = if (form.emailError) stringResource(Res.string.accounts_members_invitations_email_invalid) else null,
        enabled = !form.submitting,
        onDone = actions.onAddSubmitted,
    )
    // Only an email has a language.
    if (form.trimmedEmail.isNotEmpty()) {
        PanelLabel(stringResource(Res.string.accounts_members_invitations_language))
        ChipGroup {
            appLanguages.forEach { language ->
                ChoiceChip(
                    text = languageName(language),
                    selected = language == (form.language ?: familyLanguage),
                    onSelectedChange = { onChange { it.copy(language = language) } },
                    onlyOne = true,
                    enabled = !form.submitting,
                )
            }
        }
    }
    PanelHint(stringResource(Res.string.accounts_members_mobile_link_hint))
}

@Composable
private fun AccountFields(
    form: AddMemberForm,
    actions: MembersActions,
) {
    val onChange = actions.onAddChanged
    if (form.choices.createRoles.size > 1) {
        RolePicker(form.createRole, enabled = !form.submitting) { role -> onChange { it.copy(createRole = role) } }
    }
    val name = stringResource(Res.string.accounts_members_mobile_name)
    PanelLabel(name)
    LineField(
        state = rememberHeldTextFieldState(form.displayName) { text -> onChange { it.withDisplayName(text) } },
        label = name,
        kind = LineFieldKind.Name,
        error = if (form.displayNameError) stringResource(Res.string.accounts_validation_display_name) else null,
        maxLength = AddMemberForm.DISPLAY_NAME_MAX_LENGTH,
        enabled = !form.submitting,
        focusOnOpen = true,
    )
    val username = stringResource(Res.string.accounts_fields_username)
    PanelLabel(username, value = stringResource(Res.string.accounts_members_mobile_for_signing_in))
    LineField(
        state = rememberHeldTextFieldState(form.username) { text -> onChange { it.withUsername(text) } },
        label = username,
        kind = LineFieldKind.Code,
        error =
            when (val error = form.usernameError) {
                UsernameError.Invalid -> stringResource(Res.string.accounts_validation_username)
                is UsernameError.Taken -> stringResource(Res.string.accounts_members_mobile_username_taken, error.suggestion)
                null -> null
            },
        maxLength = AddMemberForm.USERNAME_MAX_LENGTH,
        enabled = !form.submitting,
        onDone = actions.onAddSubmitted,
    )
    PanelHint(stringResource(Res.string.accounts_members_mobile_account_hint))
}

@Composable
private fun RolePicker(
    role: MemberRole,
    enabled: Boolean,
    onPick: (MemberRole) -> Unit,
) {
    PanelLabel(stringResource(Res.string.accounts_members_mobile_joins_as))
    val roles = listOf(MemberRole.Parent, MemberRole.Child)
    val names = roles.associateWith { roleName(it) }
    SegmentedControl(
        options = roles,
        selected = role,
        onSelectedChange = onPick,
        optionLabel = { names.getValue(it) },
        enabled = enabled,
    )
}

private fun errorText(error: AddMemberError): StringResource =
    when (error) {
        AddMemberError.InviteForbidden -> Res.string.accounts_members_invitations_forbidden
        AddMemberError.AddForbidden -> Res.string.accounts_members_add_forbidden
        is AddMemberError.Failed -> failureText(error.cause)
    }
