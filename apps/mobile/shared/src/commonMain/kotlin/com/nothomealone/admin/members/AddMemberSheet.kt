package com.nothomealone.admin.members

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.composeunstyled.Text
import com.nothomealone.admin.data.INVITATION_LIFETIMES_IN_DAYS
import com.nothomealone.admin.roleName
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.language.appLanguages
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_display_name
import com.nothomealone.resources.accounts_fields_role
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_members_add_child_only
import com.nothomealone.resources.accounts_members_add_forbidden
import com.nothomealone.resources.accounts_members_add_submit
import com.nothomealone.resources.accounts_members_add_title
import com.nothomealone.resources.accounts_members_add_way_create
import com.nothomealone.resources.accounts_members_add_way_create_hint
import com.nothomealone.resources.accounts_members_add_way_invite
import com.nothomealone.resources.accounts_members_add_way_invite_hint
import com.nothomealone.resources.accounts_members_add_way_label
import com.nothomealone.resources.accounts_members_confirm_cancel
import com.nothomealone.resources.accounts_members_invitations_days
import com.nothomealone.resources.accounts_members_invitations_email
import com.nothomealone.resources.accounts_members_invitations_email_hint
import com.nothomealone.resources.accounts_members_invitations_email_invalid
import com.nothomealone.resources.accounts_members_invitations_email_optional
import com.nothomealone.resources.accounts_members_invitations_forbidden
import com.nothomealone.resources.accounts_members_invitations_language
import com.nothomealone.resources.accounts_members_invitations_lifetime
import com.nothomealone.resources.accounts_members_invitations_role
import com.nothomealone.resources.accounts_members_invitations_role_hint
import com.nothomealone.resources.accounts_members_invitations_submit
import com.nothomealone.resources.accounts_profile_language_family_default
import com.nothomealone.resources.accounts_profile_language_family_default_named
import com.nothomealone.resources.accounts_username_hint
import com.nothomealone.resources.accounts_username_taken
import com.nothomealone.resources.accounts_validation_display_name
import com.nothomealone.resources.accounts_validation_username
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.settings.signinmethods.ui.rememberHeldTextFieldState
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What 14.2's controls do: [MembersScreen] wires them to [MembersViewModel]; tests pass those they follow. */
internal class AddMemberActions(
    val onChange: ((AddMemberForm) -> AddMemberForm) -> Unit = {},
    val onSubmit: () -> Unit = {},
    /** Cancel, Back, a swipe or a tap outside it, once the sheet is off screen. */
    val onDismissed: () -> Unit = {},
)

/**
 * Add a member (design 14.2), open while [form] is given: the web's two ways to join, as [AddMemberForm.choices]
 * offers them. Invite with a link: the role, how long the link works, an optional email and its language.
 * Create the account: the display name, the username and the role, or for a Parent who isn't an admin, a
 * Child's only, which the sheet says. A wrong field stays in the sheet with the web's message under it; the
 * fields scroll under the buttons, which stay put.
 */
@Composable
internal fun AddMemberSheet(
    form: AddMemberForm?,
    familyLanguage: String?,
    actions: AddMemberActions,
    state: BottomSheetState = rememberBottomSheetState(fullHeight = true),
) {
    val scope = rememberCoroutineScope()
    val stillOpen by rememberUpdatedState(form != null)
    var drawn by remember { mutableStateOf<AddMemberForm?>(null) }
    // Each opening is drawn afresh.
    var opening by remember { mutableIntStateOf(0) }
    form?.let { drawn = it }
    LaunchedEffect(form != null) {
        if (form != null) {
            opening++
            state.expand()
        } else {
            state.hide()
        }
    }
    val shown = drawn ?: return
    key(opening) {
        BottomSheet(
            state = state,
            onDismiss = {
                drawn = null
                if (stillOpen) actions.onDismissed()
            },
            title = stringResource(Res.string.accounts_members_add_title),
            modifier = Modifier.testTag("add-member"),
            footer = {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    Button(
                        text = stringResource(Res.string.accounts_members_confirm_cancel),
                        onClick = { scope.launch { state.hide() } },
                        variant = ButtonVariant.Secondary,
                    )
                    Button(
                        text =
                            stringResource(
                                if (shown.way == AddWay.Invite) {
                                    Res.string.accounts_members_invitations_submit
                                } else {
                                    Res.string.accounts_members_add_submit
                                },
                            ),
                        onClick = actions.onSubmit,
                        loading = shown.submitting,
                        modifier = Modifier.weight(1f).testTag("add-member-submit"),
                    )
                }
            },
        ) {
            AddMemberFields(form = shown, familyLanguage = familyLanguage, onChange = actions.onChange)
        }
    }
}

@Composable
private fun AddMemberFields(
    form: AddMemberForm,
    familyLanguage: String?,
    onChange: ((AddMemberForm) -> AddMemberForm) -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(bottom = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        if (form.choices.invite && form.choices.createRoles.isNotEmpty()) {
            Column {
                SectionLabel(stringResource(Res.string.accounts_members_add_way_label))
                ChoiceList(
                    choices =
                        listOf(
                            Choice(
                                AddWay.Invite,
                                stringResource(Res.string.accounts_members_add_way_invite),
                                stringResource(Res.string.accounts_members_add_way_invite_hint),
                            ),
                            Choice(
                                AddWay.Create,
                                stringResource(Res.string.accounts_members_add_way_create),
                                stringResource(Res.string.accounts_members_add_way_create_hint),
                            ),
                        ),
                    selected = form.way,
                    onChoose = { way -> onChange { it.copy(way = way) } },
                    modifier = Modifier.testTag("add-member-way"),
                )
            }
        }
        when (form.way) {
            AddWay.Invite -> InviteFields(form, familyLanguage, onChange)
            AddWay.Create -> CreateFields(form, onChange)
        }
        form.error?.let { error ->
            Alert(
                text = stringResource(errorText(error)),
                variant = AlertVariant.Danger,
                modifier = Modifier.padding(horizontal = NhaSpacing.space5).testTag("add-member-error"),
            )
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.label,
        color = NhaTheme.colors.foreground,
        modifier =
            Modifier
                .padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space1)
                .semantics { heading() },
    )
}

@Composable
private fun InviteFields(
    form: AddMemberForm,
    familyLanguage: String?,
    onChange: ((AddMemberForm) -> AddMemberForm) -> Unit,
) {
    val padded = Modifier.padding(horizontal = NhaSpacing.space5)
    Field(
        label = stringResource(Res.string.accounts_members_invitations_role),
        hint = stringResource(Res.string.accounts_members_invitations_role_hint),
        modifier = padded,
    ) {
        RoleControl(selected = form.inviteRole, roles = listOf(MemberRole.Child, MemberRole.Parent), testTag = "invite-role") { role ->
            onChange { it.copy(inviteRole = role) }
        }
    }
    Field(label = stringResource(Res.string.accounts_members_invitations_lifetime), modifier = padded) {
        val labels =
            INVITATION_LIFETIMES_IN_DAYS.associateWith {
                pluralStringResource(
                    Res.plurals.accounts_members_invitations_days,
                    it,
                    it,
                )
            }
        SegmentedControl(
            options = INVITATION_LIFETIMES_IN_DAYS,
            selected = form.lifetimeInDays,
            onSelectedChange = { days -> onChange { it.copy(lifetimeInDays = days) } },
            optionLabel = { labels.getValue(it) },
            modifier = Modifier.testTag("invite-lifetime"),
        )
    }
    val email = rememberHeldTextFieldState(form.email) { text -> onChange { it.copy(email = text) } }
    Field(
        label =
            stringResource(Res.string.accounts_members_invitations_email) + " " +
                stringResource(Res.string.accounts_members_invitations_email_optional),
        hint = stringResource(Res.string.accounts_members_invitations_email_hint),
        error = if (form.emailError) stringResource(Res.string.accounts_members_invitations_email_invalid) else null,
        modifier = padded,
    ) { control ->
        Input(
            state = email,
            field = control,
            placeholder = EMAIL_PLACEHOLDER,
            keyboardOptions =
                KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Done,
                ),
            modifier = Modifier.testTag("invite-email"),
        )
    }
    Column {
        SectionLabel(stringResource(Res.string.accounts_members_invitations_language))
        val familyDefault =
            familyLanguage?.let { stringResource(Res.string.accounts_profile_language_family_default_named, languageName(it)) }
                ?: stringResource(Res.string.accounts_profile_language_family_default)
        val names = appLanguages.associateWith { languageName(it) }
        ChoiceList(
            choices = listOf(Choice<String?>(null, familyDefault)) + appLanguages.map { Choice<String?>(it, names.getValue(it)) },
            selected = form.language,
            onChoose = { language -> onChange { it.copy(language = language) } },
            modifier = Modifier.testTag("invite-language"),
        )
    }
}

@Composable
private fun CreateFields(
    form: AddMemberForm,
    onChange: ((AddMemberForm) -> AddMemberForm) -> Unit,
) {
    val padded = Modifier.padding(horizontal = NhaSpacing.space5)
    val displayName = rememberHeldTextFieldState(form.displayName) { text -> onChange { it.copy(displayName = text) } }
    Field(
        label = stringResource(Res.string.accounts_fields_display_name),
        error = if (form.displayNameError) stringResource(Res.string.accounts_validation_display_name) else null,
        modifier = padded,
    ) { control ->
        Input(
            state = displayName,
            field = control,
            inputTransformation = InputTransformation.maxLength(AddMemberForm.DISPLAY_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
            modifier = Modifier.testTag("create-display-name"),
        )
    }
    val username = rememberHeldTextFieldState(form.username) { text -> onChange { it.copy(username = text) } }
    Field(
        label = stringResource(Res.string.accounts_fields_username),
        hint = stringResource(Res.string.accounts_username_hint),
        error =
            when (form.usernameError) {
                UsernameError.Invalid -> stringResource(Res.string.accounts_validation_username)
                UsernameError.Taken -> stringResource(Res.string.accounts_username_taken)
                null -> null
            },
        modifier = padded,
    ) { control ->
        Input(
            state = username,
            field = control,
            inputTransformation = InputTransformation.maxLength(AddMemberForm.USERNAME_MAX_LENGTH),
            keyboardOptions =
                KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Done,
                ),
            modifier = Modifier.testTag("create-username"),
        )
    }
    val roles = form.choices.createRoles
    if (roles.size > 1) {
        Field(label = stringResource(Res.string.accounts_fields_role), modifier = padded) {
            RoleControl(selected = form.createRole, roles = roles, testTag = "create-role") { role ->
                onChange { it.copy(createRole = role) }
            }
        }
    } else {
        Text(
            text = stringResource(Res.string.accounts_members_add_child_only),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            modifier = padded.testTag("create-child-only"),
        )
    }
}

@Composable
private fun RoleControl(
    selected: MemberRole,
    roles: List<MemberRole>,
    testTag: String,
    onSelected: (MemberRole) -> Unit,
) {
    val labels = roles.associateWith { roleName(it) }
    SegmentedControl(
        options = roles,
        selected = selected,
        onSelectedChange = onSelected,
        optionLabel = { labels.getValue(it) },
        modifier = Modifier.testTag(testTag),
    )
}

private fun errorText(error: AddMemberError) =
    when (error) {
        AddMemberError.InviteForbidden -> {
            Res.string.accounts_members_invitations_forbidden
        }

        AddMemberError.AddForbidden -> {
            Res.string.accounts_members_add_forbidden
        }

        is AddMemberError.Failed -> {
            if (error.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
        }
    }

private const val EMAIL_PLACEHOLDER = "name@example.com"
