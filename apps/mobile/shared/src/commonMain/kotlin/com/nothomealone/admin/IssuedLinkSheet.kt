package com.nothomealone.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.admin.data.EmailFailure
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.IssuedInvitation
import com.nothomealone.admin.data.IssuedLink
import com.nothomealone.auth.MemberRole
import com.nothomealone.platform.TextSharer
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_invitations_emailing_failed_authentication_failed
import com.nothomealone.resources.accounts_members_invitations_emailing_failed_connection_failed
import com.nothomealone.resources.accounts_members_invitations_emailing_failed_rejected
import com.nothomealone.resources.accounts_members_invitations_emailing_not_set
import com.nothomealone.resources.accounts_members_invitations_emailing_previous_link
import com.nothomealone.resources.accounts_members_invitations_emailing_sent
import com.nothomealone.resources.accounts_members_invitations_link_body
import com.nothomealone.resources.accounts_members_invitations_link_title
import com.nothomealone.resources.accounts_members_link_body
import com.nothomealone.resources.accounts_members_link_copied
import com.nothomealone.resources.accounts_members_link_copy
import com.nothomealone.resources.accounts_members_link_copy_failed
import com.nothomealone.resources.accounts_members_link_done
import com.nothomealone.resources.accounts_members_link_shown_once
import com.nothomealone.resources.accounts_members_link_title
import com.nothomealone.resources.accounts_roles_child
import com.nothomealone.resources.accounts_roles_parent
import com.nothomealone.resources.accounts_sign_in_methods_mobile_share
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** A link 14.9 shows only this once. */
sealed interface IssuedLinkShown {
    val link: IssuedLink

    /** "Create invitation", or "Send again" when the email didn't go ([resent]), with what became of the email. */
    data class Invitation(
        val issued: IssuedInvitation,
        val resent: Boolean = false,
    ) : IssuedLinkShown {
        override val link: IssuedLink get() = issued.link
    }

    /** "Create the account" or "Create set-up link": the set-up link of [name], for 24 hours. */
    data class SetupLink(
        val name: String,
        override val link: IssuedLink,
    ) : IssuedLinkShown
}

/**
 * The link just made (design 14.9), shown only this once while [shown] is given: what it is for and when it
 * expires, what became of an invitation's email, the link with "Copy link" and "Share", and Done. A swipe, a
 * tap outside it and Back do nothing, so the link isn't lost by accident (docs/mobile-app/decisions/0015);
 * Done slides it away and [onDone] follows once it is off screen, where the link is forgotten.
 */
@Composable
fun IssuedLinkSheet(
    shown: IssuedLinkShown?,
    textSharer: TextSharer,
    onDone: () -> Unit,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    state: BottomSheetState = rememberBottomSheetState(),
) {
    val scope = rememberCoroutineScope()
    // Read outside the sheet, which is a window of its own, so the copy goes where the screen's would.
    val clipboard = LocalClipboard.current
    var drawn by remember { mutableStateOf<IssuedLinkShown?>(null) }
    var opening by remember { mutableIntStateOf(0) }
    shown?.let { drawn = it }
    LaunchedEffect(shown != null) {
        if (shown != null) {
            opening++
            state.expand()
        } else {
            state.hide()
        }
    }
    val link = drawn ?: return
    key(opening) {
        BottomSheet(
            state = state,
            onDismiss = {
                drawn = null
                onDone()
            },
            title = title(link),
            dismissable = false,
            modifier = Modifier.testTag("issued-link"),
            footer = {
                Button(
                    text = stringResource(Res.string.accounts_members_link_done),
                    onClick = { scope.launch { state.hide() } },
                    modifier = Modifier.fillMaxWidth().testTag("issued-link-done"),
                )
            },
        ) {
            IssuedLinkBody(shown = link, clipboard = clipboard, textSharer = textSharer, timeZone = timeZone)
        }
    }
}

@Composable
private fun title(shown: IssuedLinkShown): String =
    when (shown) {
        is IssuedLinkShown.Invitation -> stringResource(Res.string.accounts_members_invitations_link_title)
        is IssuedLinkShown.SetupLink -> stringResource(Res.string.accounts_members_link_title, shown.name)
    }

@Composable
private fun IssuedLinkBody(
    shown: IssuedLinkShown,
    clipboard: Clipboard,
    textSharer: TextSharer,
    timeZone: TimeZone,
) {
    val colors = NhaTheme.colors
    val scope = rememberCoroutineScope()
    val url = shown.link.url
    var copied by remember(url) { mutableStateOf(false) }
    var copyFailed by remember(url) { mutableStateOf(false) }
    val expires = longDate(shown.link.expiresAt, timeZone)
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        Text(
            text =
                when (shown) {
                    is IssuedLinkShown.Invitation -> {
                        stringResource(Res.string.accounts_members_invitations_link_body, roleName(shown.issued.invitation.role), expires)
                    }

                    is IssuedLinkShown.SetupLink -> {
                        stringResource(Res.string.accounts_members_link_body, shown.name, expires)
                    }
                },
            style = NhaTheme.typography.body,
            color = colors.mutedForeground,
        )
        if (shown is IssuedLinkShown.Invitation) EmailNotice(shown)
        val shape = RoundedCornerShape(NhaRadius.md)
        SelectionContainer {
            Text(
                text = url,
                style = NhaTheme.typography.mono,
                color = colors.foreground,
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .background(colors.muted, shape)
                        .border(NhaBorderWidth.borderWidth, colors.border, shape)
                        .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2Point5)
                        .testTag("issued-link-url"),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            Button(
                text = stringResource(if (copied) Res.string.accounts_members_link_copied else Res.string.accounts_members_link_copy),
                onClick = {
                    scope.launch {
                        try {
                            clipboard.setClipEntry(sensitivePlainTextClipEntry(url))
                            // Android 13 and later confirm a copy themselves.
                            copied = !systemConfirmsCopy
                            copyFailed = false
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            copyFailed = true
                        }
                    }
                },
                variant = ButtonVariant.Secondary,
                leadingIcon = if (copied) Res.drawable.ic_check else Res.drawable.ic_copy,
                modifier = Modifier.weight(1f).testTag("issued-link-copy"),
            )
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_share),
                onClick = { textSharer.share(url) },
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_share_2,
                modifier = Modifier.weight(1f).testTag("issued-link-share"),
            )
        }
        if (copyFailed) {
            Alert(text = stringResource(Res.string.accounts_members_link_copy_failed), variant = AlertVariant.Danger)
        }
        Text(
            text = stringResource(Res.string.accounts_members_link_shown_once),
            style = NhaTheme.typography.caption,
            color = colors.mutedForeground,
        )
    }
}

/** What became of the invitation's email, as on the web: sent, no mail server, or why the server didn't take it. */
@Composable
private fun EmailNotice(shown: IssuedLinkShown.Invitation) {
    val email = shown.issued.email
    val previous = if (shown.resent) " " + stringResource(Res.string.accounts_members_invitations_emailing_previous_link) else ""
    when (email) {
        InvitationEmail.None -> {}

        InvitationEmail.Sent -> {
            Alert(
                text =
                    stringResource(
                        Res.string.accounts_members_invitations_emailing_sent,
                        shown.issued.invitation.email
                            .orEmpty(),
                    ) +
                        previous,
                variant = AlertVariant.Success,
                modifier = Modifier.testTag("issued-link-email"),
            )
        }

        InvitationEmail.NotSet -> {
            Alert(
                text = stringResource(Res.string.accounts_members_invitations_emailing_not_set) + previous,
                modifier = Modifier.testTag("issued-link-email"),
            )
        }

        is InvitationEmail.Failed -> {
            Alert(
                text = stringResource(emailFailureText(email.reason)) + previous,
                variant = AlertVariant.Warning,
                modifier = Modifier.testTag("issued-link-email"),
            )
        }
    }
}

private fun emailFailureText(reason: EmailFailure): StringResource =
    when (reason) {
        EmailFailure.ConnectionFailed -> Res.string.accounts_members_invitations_emailing_failed_connection_failed
        EmailFailure.AuthenticationFailed -> Res.string.accounts_members_invitations_emailing_failed_authentication_failed
        EmailFailure.Rejected -> Res.string.accounts_members_invitations_emailing_failed_rejected
    }

/** "Parent" or "Child", as `accounts.roles`. */
@Composable
internal fun roleName(role: MemberRole): String =
    stringResource(
        when (role) {
            MemberRole.Parent -> Res.string.accounts_roles_parent
            MemberRole.Child -> Res.string.accounts_roles_child
        },
    )

/** A day as "25 December 2026", as the web's long date. */
@Composable
private fun longDate(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    return stringResource(
        Res.string.mobile_newer_app_date,
        date.day.toString(),
        stringResource(monthName(date.month)),
        date.year.toString(),
    )
}
