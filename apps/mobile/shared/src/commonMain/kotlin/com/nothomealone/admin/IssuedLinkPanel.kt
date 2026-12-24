package com.nothomealone.admin

import androidx.compose.runtime.Composable
import com.nothomealone.admin.data.EmailFailure
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.IssuedInvitation
import com.nothomealone.admin.data.IssuedLink
import com.nothomealone.auth.MemberRole
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_mobile_close_without_copy
import com.nothomealone.resources.accounts_members_mobile_copy_and_close
import com.nothomealone.resources.accounts_members_mobile_copy_failed
import com.nothomealone.resources.accounts_members_mobile_earlier_stopped
import com.nothomealone.resources.accounts_members_mobile_email_not_sent
import com.nothomealone.resources.accounts_members_mobile_emailed_to
import com.nothomealone.resources.accounts_members_mobile_give_to_child
import com.nothomealone.resources.accounts_members_mobile_give_to_parent
import com.nothomealone.resources.accounts_members_mobile_link_ready
import com.nothomealone.resources.accounts_members_mobile_mail_server_refused
import com.nothomealone.resources.accounts_members_mobile_mail_server_sign_in
import com.nothomealone.resources.accounts_members_mobile_mail_server_unreachable
import com.nothomealone.resources.accounts_members_mobile_new_link_ready
import com.nothomealone.resources.accounts_members_mobile_no_mail_server
import com.nothomealone.resources.accounts_members_mobile_setup_link_title
import com.nothomealone.resources.accounts_members_mobile_share_another_way
import com.nothomealone.resources.accounts_members_mobile_shown_once
import com.nothomealone.resources.accounts_members_mobile_today_at
import com.nothomealone.resources.accounts_members_mobile_tomorrow_at
import com.nothomealone.resources.accounts_members_mobile_works_once_until
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_mail
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayText
import com.nothomealone.ui.components.CodeBox
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.rememberCopying
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** A link shown only this once. */
sealed interface IssuedLinkShown {
    val link: IssuedLink

    /** An invitation just made, or sent again when the email didn't go ([resent]), with what became of the email. */
    data class Invitation(
        val issued: IssuedInvitation,
        val resent: Boolean = false,
    ) : IssuedLinkShown {
        override val link: IssuedLink get() = issued.link
    }

    /** The set-up link of [name], for 24 hours. */
    data class SetupLink(
        val name: String,
        override val link: IssuedLink,
    ) : IssuedLinkShown
}

/**
 * The link just made, shown only this once: what it is for, what became of an invitation's email, and the link. Only the
 * wide button closes the panel, once it copied the link (docs/mobile-app/decisions/0015); while copying doesn't work, a
 * choice closes it without. [onClose] says whether the screen still has to say that it was copied, as Android may do so.
 */
@Composable
internal fun issuedLinkPanel(
    shown: IssuedLinkShown,
    clock: PhoneClock,
    onShare: (String) -> Unit,
    onClose: (sayCopied: Boolean) -> Unit,
): DockPanel {
    val url = shown.link.url
    val copying = rememberCopying(url, secret = true)
    val title = linkTitle(shown)
    return DockPanel(
        key = url,
        title = title,
        onClose = {},
        locked = true,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_members_mobile_copy_and_close),
                onClick = { copying.copy(onCopied = { onClose(copying.saysCopied) }) },
                icon = Res.drawable.ic_copy,
                hasCross = false,
                choices =
                    listOfNotNull(
                        DockChoice(stringResource(Res.string.accounts_members_mobile_share_another_way)) { onShare(url) },
                        DockChoice(stringResource(Res.string.accounts_members_mobile_close_without_copy)) { onClose(false) }
                            .takeIf { copying.failed },
                    ),
            )
        },
    ) {
        PanelTitle(title, supporting = linkAbout(shown, clock))
        if (shown is IssuedLinkShown.Invitation) EmailOutcome(shown.issued)
        CodeBox(url)
        if (copying.failed) PanelError(stringResource(Res.string.accounts_members_mobile_copy_failed))
        PanelHint(stringResource(Res.string.accounts_members_mobile_shown_once))
    }
}

@Composable
private fun linkTitle(shown: IssuedLinkShown): String =
    when (shown) {
        is IssuedLinkShown.Invitation -> {
            stringResource(
                if (shown.resent) Res.string.accounts_members_mobile_new_link_ready else Res.string.accounts_members_mobile_link_ready,
            )
        }

        is IssuedLinkShown.SetupLink -> {
            stringResource(Res.string.accounts_members_mobile_setup_link_title, shown.name)
        }
    }

@Composable
private fun linkAbout(
    shown: IssuedLinkShown,
    clock: PhoneClock,
): String =
    when (shown) {
        is IssuedLinkShown.Invitation -> {
            stringResource(
                when {
                    shown.resent -> Res.string.accounts_members_mobile_earlier_stopped
                    shown.issued.invitation.role == MemberRole.Parent -> Res.string.accounts_members_mobile_give_to_parent
                    else -> Res.string.accounts_members_mobile_give_to_child
                },
            )
        }

        is IssuedLinkShown.SetupLink -> {
            stringResource(Res.string.accounts_members_mobile_works_once_until, untilText(shown.link.expiresAt, clock))
        }
    }

/** Where the invitation was emailed, or why it wasn't and what to do instead. */
@Composable
private fun EmailOutcome(issued: IssuedInvitation) {
    val notSent =
        when (val email = issued.email) {
            InvitationEmail.None -> {
                return
            }

            InvitationEmail.Sent -> {
                PanelText(stringResource(Res.string.accounts_members_mobile_emailed_to, issued.invitation.email.orEmpty()))
                return
            }

            InvitationEmail.NotSet -> {
                Res.string.accounts_members_mobile_no_mail_server
            }

            is InvitationEmail.Failed -> {
                when (email.reason) {
                    EmailFailure.ConnectionFailed -> Res.string.accounts_members_mobile_mail_server_unreachable
                    EmailFailure.AuthenticationFailed -> Res.string.accounts_members_mobile_mail_server_sign_in
                    EmailFailure.Rejected -> Res.string.accounts_members_mobile_mail_server_refused
                }
            }
        }
    WarningRow(
        title = stringResource(Res.string.accounts_members_mobile_email_not_sent),
        text = stringResource(notSent),
        icon = Res.drawable.ic_mail,
    )
}

/** When a link stops working, as it reads after "until": today's or tomorrow's time, else the day, "28 December". */
@Composable
internal fun untilText(
    instant: Instant,
    clock: PhoneClock,
): String {
    val at = instant.toLocalDateTime(clock.zone)
    return when (clock.today.daysUntil(at.date)) {
        0 -> stringResource(Res.string.accounts_members_mobile_today_at, clockText(at.time))
        1 -> stringResource(Res.string.accounts_members_mobile_tomorrow_at, clockText(at.time))
        else -> dayText(instant, clock)
    }
}
