package com.nothomealone.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_email_close
import com.nothomealone.resources.accounts_profile_email_confirm
import com.nothomealone.resources.accounts_profile_email_none
import com.nothomealone.resources.accounts_profile_email_pending_link_open
import com.nothomealone.resources.accounts_profile_email_pending_no_link
import com.nothomealone.resources.accounts_profile_email_send_again
import com.nothomealone.resources.accounts_profile_email_title
import com.nothomealone.resources.accounts_profile_email_unavailable
import com.nothomealone.resources.accounts_profile_mobile_email_on_web
import com.nothomealone.resources.accounts_settings_mobile_date_and_time
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * The member's email (accounts-and-access 0027): the confirmed address, and the one waiting to be
 * confirmed with "Confirm" (or "Send again" once a link went), which waits while the link is on its way
 * and while no mail server is set up says an admin must set one. Changing the address, or using a linked
 * account's, asks for a recent sign-in the app can't renew, so it hands off to the web.
 */
@Composable
internal fun EmailDialog(
    visible: Boolean,
    profile: Profile,
    sending: Boolean,
    onConfirm: () -> Unit,
    onOpenOnWeb: () -> Unit,
    onClose: () -> Unit,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val pending = profile.pendingEmail
    Dialog(visible = visible, title = stringResource(Res.string.accounts_profile_email_title), onDismissRequest = onClose) {
        Column(
            modifier = Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(bottom = NhaSpacing.space5),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text = profile.email ?: stringResource(Res.string.accounts_profile_email_none),
                style = typography.body,
                color = if (profile.email != null) colors.foreground else colors.mutedForeground,
            )
            if (pending != null) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                    PendingEmailLine(address = pending.address, style = typography.body)
                    Text(
                        text =
                            pending.linkExpiresAt?.let {
                                stringResource(Res.string.accounts_profile_email_pending_link_open, linkExpiry(it, profileZone(profile)))
                            } ?: stringResource(Res.string.accounts_profile_email_pending_no_link),
                        style = typography.bodySm,
                        color = colors.mutedForeground,
                    )
                    if (!profile.emailConfirmationAvailable) {
                        Text(
                            text = stringResource(Res.string.accounts_profile_email_unavailable),
                            style = typography.bodySm,
                            color = colors.subtleForeground,
                        )
                    }
                }
            }
            Button(
                text = stringResource(Res.string.accounts_profile_mobile_email_on_web),
                onClick = onOpenOnWeb,
                variant = ButtonVariant.Secondary,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        DialogButtons {
            Button(text = stringResource(Res.string.accounts_profile_email_close), onClick = onClose, variant = ButtonVariant.Ghost)
            if (pending != null) {
                Button(
                    text =
                        stringResource(
                            if (pending.linkExpiresAt == null) {
                                Res.string.accounts_profile_email_confirm
                            } else {
                                Res.string.accounts_profile_email_send_again
                            },
                        ),
                    onClick = onConfirm,
                    enabled = profile.emailConfirmationAvailable,
                    loading = sending,
                )
            }
        }
    }
}

/** Until when the last link works, as "14 December, 21:10" where the member is. */
@Composable
private fun linkExpiry(
    expiresAt: Instant,
    timeZone: TimeZone,
): String {
    val date = expiresAt.toLocalDateTime(timeZone).date
    val day = stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), stringResource(monthName(date.month)))
    return stringResource(Res.string.accounts_settings_mobile_date_and_time, day, clockTime(expiresAt, timeZone))
}

/** The zone the profile says the member is in: their own, else the family's. */
private fun profileZone(profile: Profile): TimeZone =
    runCatching { TimeZone.of(profile.timeZone ?: profile.familyTimeZone) }.getOrElse { TimeZone.currentSystemDefault() }
