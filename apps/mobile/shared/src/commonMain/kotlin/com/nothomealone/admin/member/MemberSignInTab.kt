package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_end_sessions_action
import com.nothomealone.resources.accounts_member_end_sessions_description
import com.nothomealone.resources.accounts_member_mobile_copy_password
import com.nothomealone.resources.accounts_member_one_time_password_action
import com.nothomealone.resources.accounts_member_one_time_password_confirm
import com.nothomealone.resources.accounts_member_one_time_password_confirm_body
import com.nothomealone.resources.accounts_member_one_time_password_description
import com.nothomealone.resources.accounts_member_one_time_password_dialog_title
import com.nothomealone.resources.accounts_member_one_time_password_done
import com.nothomealone.resources.accounts_member_one_time_password_label
import com.nothomealone.resources.accounts_member_one_time_password_title
import com.nothomealone.resources.accounts_member_setup_link_action
import com.nothomealone.resources.accounts_member_setup_link_description
import com.nothomealone.resources.accounts_member_setup_link_title
import com.nothomealone.resources.accounts_member_sign_in_password
import com.nothomealone.resources.accounts_member_sign_in_sessions
import com.nothomealone.resources.accounts_member_sso_links_intro
import com.nothomealone.resources.accounts_member_sso_links_load_failed
import com.nothomealone.resources.accounts_member_sso_links_none
import com.nothomealone.resources.accounts_member_sso_links_title
import com.nothomealone.resources.accounts_members_confirm_cancel
import com.nothomealone.resources.accounts_members_link_copied
import com.nothomealone.resources.accounts_members_link_done
import com.nothomealone.resources.accounts_password_rejected_breached
import com.nothomealone.resources.accounts_password_rejected_too_long
import com.nothomealone.resources.accounts_password_rejected_too_short
import com.nothomealone.resources.accounts_password_rejected_unchanged
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.ui.rememberHeldTextFieldState
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.PasswordInput
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Sign-in (design 14.12): Password, with "Create set-up link" (14.9) and "Set one-time password"; the member's
 * linked sign-ins, each with Unlink; and Sessions, with "End all sessions".
 */
@Composable
internal fun SignInTab(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
) {
    val name = member.displayName
    RefreshableLists(onRefresh = actions.onRefresh) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(NhaSpacing.space4)
                    .testTag("member-sign-in"),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            SectionTitle(stringResource(Res.string.accounts_member_sign_in_password))
            ActionCard(
                title = stringResource(Res.string.accounts_member_setup_link_title),
                description = stringResource(Res.string.accounts_member_setup_link_description),
                action = stringResource(Res.string.accounts_member_setup_link_action),
                working = MemberWork.SetupLink in uiState.working,
                onClick = actions.onCreateSetupLink,
                tag = "member-setup-link",
            )
            ActionCard(
                title = stringResource(Res.string.accounts_member_one_time_password_title),
                description = stringResource(Res.string.accounts_member_one_time_password_description),
                action = stringResource(Res.string.accounts_member_one_time_password_action),
                working = false,
                onClick = actions.onOneTimePassword,
                tag = "member-one-time-password",
            )
            SectionTitle(stringResource(Res.string.accounts_member_sso_links_title))
            SsoLinks(uiState = uiState, name = name, actions = actions)
            SectionTitle(stringResource(Res.string.accounts_member_sign_in_sessions))
            ActionCard(
                title = stringResource(Res.string.accounts_member_end_sessions_action),
                description = stringResource(Res.string.accounts_member_end_sessions_description),
                action = stringResource(Res.string.accounts_member_end_sessions_action),
                working = MemberWork.EndSessions in uiState.working,
                onClick = actions.onEndSessions,
                tag = "member-end-sessions",
            )
        }
    }
}

@Composable
private fun SsoLinks(
    uiState: MemberUiState,
    name: String,
    actions: MemberActions,
) {
    val muted = NhaTheme.colors.mutedForeground
    when (val links = uiState.ssoLinks) {
        LoadState.Loading -> {}

        is LoadState.Error -> {
            Text(stringResource(Res.string.accounts_member_sso_links_load_failed), style = NhaTheme.typography.bodySm, color = muted)
        }

        is LoadState.Content -> {
            if (links.data.isEmpty()) {
                Text(stringResource(Res.string.accounts_member_sso_links_none, name), style = NhaTheme.typography.bodySm, color = muted)
            } else {
                Text(stringResource(Res.string.accounts_member_sso_links_intro, name), style = NhaTheme.typography.bodySm, color = muted)
                Card(modifier = Modifier.fillMaxWidth().testTag("member-sso-links")) {
                    links.data.forEach { link ->
                        ListRow(
                            title = link.providerName,
                            supportingText = link.email,
                            trailing = {
                                Button(
                                    text = stringResource(Res.string.accounts_sign_in_methods_linked_unlink),
                                    onClick = { actions.onUnlink(link) },
                                    variant = ButtonVariant.Ghost,
                                    enabled = MemberWork.Unlink !in uiState.working,
                                    modifier = Modifier.testTag("member-unlink-${link.id}"),
                                )
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text = text, style = NhaTheme.typography.sectionTitle, color = NhaTheme.colors.foreground)
}

/**
 * "Set one-time password" (design 14.12): the password the admin chooses, with the web's check of what it does;
 * once set, the password shown this once with Copy, forgotten when the sheet closes.
 */
@Composable
internal fun OneTimePasswordSheet(
    form: OneTimePasswordForm?,
    name: String,
    actions: MemberActions,
) {
    val state = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    LaunchedEffect(form != null) { if (form != null) state.expand() else state.hide() }
    val shown = form ?: return
    BottomSheet(
        state = state,
        onDismiss = actions.onOneTimePasswordDismissed,
        title = stringResource(Res.string.accounts_member_one_time_password_dialog_title, name),
        // Once the password shows, only Done closes the sheet: a stray swipe would lose it for good.
        dismissable = !shown.submitting && !shown.set,
        modifier = Modifier.testTag("one-time-password-sheet"),
        footer = {
            if (shown.set) {
                Button(
                    text = stringResource(Res.string.accounts_members_link_done),
                    onClick = { scope.launch { state.hide() } },
                    modifier = Modifier.fillMaxWidth().testTag("one-time-password-done"),
                )
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    Button(
                        text = stringResource(Res.string.accounts_members_confirm_cancel),
                        onClick = { scope.launch { state.hide() } },
                        variant = ButtonVariant.Ghost,
                        enabled = !shown.submitting,
                        modifier = Modifier.weight(1f),
                    )
                    Button(
                        text = stringResource(Res.string.accounts_member_one_time_password_confirm),
                        onClick = actions.onOneTimePasswordSubmitted,
                        loading = shown.submitting,
                        modifier = Modifier.weight(1f).testTag("one-time-password-submit"),
                    )
                }
            }
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            if (shown.set) SetPassword(shown.password, name) else PasswordField(shown, name, actions)
        }
    }
}

@Composable
private fun PasswordField(
    form: OneTimePasswordForm,
    name: String,
    actions: MemberActions,
) {
    val password = rememberHeldTextFieldState(form.password, actions.onOneTimePasswordChange)
    Text(
        text = stringResource(Res.string.accounts_member_one_time_password_confirm_body, name),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
    )
    val error =
        form.shownRejections
            .sortedBy { it.ordinal }
            .map {
                stringResource(
                    it.message,
                )
            }.takeIf { it.isNotEmpty() }
            ?.joinToString(" ")
    Field(label = stringResource(Res.string.accounts_member_one_time_password_label), error = error) {
        PasswordInput(state = password, field = it, currentPassword = false, modifier = Modifier.testTag("one-time-password"))
    }
}

@Composable
private fun SetPassword(
    password: String,
    name: String,
) {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var copied by remember { mutableStateOf(false) }
    Text(
        text = stringResource(Res.string.accounts_member_one_time_password_done, name),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
    )
    SelectionContainer {
        Text(
            text = password,
            style = NhaTheme.typography.mono,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.testTag("one-time-password-shown"),
        )
    }
    Button(
        text = stringResource(if (copied) Res.string.accounts_members_link_copied else Res.string.accounts_member_mobile_copy_password),
        onClick = {
            scope.launch {
                runCatching { clipboard.setClipEntry(sensitivePlainTextClipEntry(password)) }.onSuccess { copied = true }
            }
        },
        variant = ButtonVariant.Secondary,
        modifier = Modifier.fillMaxWidth().testTag("one-time-password-copy"),
    )
}

/** The web's `passwordRejected` text for each reason. */
private val PasswordRejection.message: StringResource
    get() =
        when (this) {
            PasswordRejection.TooShort -> Res.string.accounts_password_rejected_too_short
            PasswordRejection.TooLong -> Res.string.accounts_password_rejected_too_long
            PasswordRejection.Breached -> Res.string.accounts_password_rejected_breached
            PasswordRejection.Unchanged -> Res.string.accounts_password_rejected_unchanged
        }
