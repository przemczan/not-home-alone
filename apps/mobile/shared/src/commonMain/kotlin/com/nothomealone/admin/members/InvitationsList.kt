package com.nothomealone.admin.members

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.roleName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_add_way_invite
import com.nothomealone.resources.accounts_members_invitations_emailed
import com.nothomealone.resources.accounts_members_invitations_empty
import com.nothomealone.resources.accounts_members_invitations_empty_body
import com.nothomealone.resources.accounts_members_invitations_expires
import com.nothomealone.resources.accounts_members_invitations_expires_no_maker
import com.nothomealone.resources.accounts_members_invitations_intro
import com.nothomealone.resources.accounts_members_invitations_joins_as
import com.nothomealone.resources.accounts_members_invitations_revoke_action
import com.nothomealone.resources.accounts_members_invitations_send_again_action
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * The open invitations (design 14.3), an admin's only, which a pull loads again: what they are for, then a card
 * per invitation with the role it joins as, when it expires and who made it, and the email it went to. "Send
 * again" shows only for an invitation with an email; "Revoke" asks first. [members] name who made each.
 */
@Composable
internal fun InvitationsList(
    invitations: List<Invitation>,
    members: List<AdminMember>,
    sending: Set<String>,
    actions: MembersActions,
    bottomRoom: Dp,
    timeZone: TimeZone,
) {
    RefreshableLists(onRefresh = actions.onRefresh) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().testTag("invitations"),
            contentPadding =
                PaddingValues(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = bottomRoom),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            item(key = "intro") {
                Text(
                    text = stringResource(Res.string.accounts_members_invitations_intro),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
            items(invitations, key = { it.id }) { invitation ->
                InvitationCard(
                    invitation = invitation,
                    maker = members.firstOrNull { it.id == invitation.createdBy },
                    sending = invitation.id in sending,
                    onSendAgain = { actions.onSendAgain(invitation) },
                    onRevoke = { actions.onRevoke(invitation) },
                    timeZone = timeZone,
                )
            }
        }
    }
}

@Composable
private fun InvitationCard(
    invitation: Invitation,
    maker: AdminMember?,
    sending: Boolean,
    onSendAgain: () -> Unit,
    onRevoke: () -> Unit,
    timeZone: TimeZone,
) {
    val colors = NhaTheme.colors
    Card(modifier = Modifier.fillMaxWidth().testTag("invitation-${invitation.id}")) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
                IconTile(icon = if (invitation.email != null) Res.drawable.ic_mail else Res.drawable.ic_link, accent = false)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(Res.string.accounts_members_invitations_joins_as, roleName(invitation.role)),
                        style = NhaTheme.typography.cardTitle,
                        color = colors.foreground,
                    )
                    val expires = shortDate(invitation.expiresAt, timeZone)
                    val made = shortDate(invitation.createdAt, timeZone)
                    Text(
                        text =
                            if (maker != null) {
                                stringResource(Res.string.accounts_members_invitations_expires, expires, maker.displayName, made)
                            } else {
                                stringResource(Res.string.accounts_members_invitations_expires_no_maker, expires, made)
                            },
                        style = NhaTheme.typography.bodySm,
                        color = colors.mutedForeground,
                    )
                    invitation.email?.let { email ->
                        Text(
                            text =
                                invitation.emailedAt?.let {
                                    stringResource(Res.string.accounts_members_invitations_emailed, email, shortDate(it, timeZone))
                                } ?: email,
                            style = NhaTheme.typography.bodySm,
                            color = colors.mutedForeground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            Box(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.align(Alignment.CenterEnd).offset(x = NhaSpacing.space3Point5),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
                ) {
                    if (invitation.email != null) {
                        Button(
                            text = stringResource(Res.string.accounts_members_invitations_send_again_action),
                            onClick = onSendAgain,
                            variant = ButtonVariant.Ghost,
                            loading = sending,
                            modifier = Modifier.testTag("invitation-send-again"),
                        )
                    }
                    Button(
                        text = stringResource(Res.string.accounts_members_invitations_revoke_action),
                        onClick = onRevoke,
                        variant = ButtonVariant.DangerGhost,
                        modifier = Modifier.testTag("invitation-revoke"),
                    )
                }
            }
        }
    }
}

/** Design 14.10: nothing open, with "Invite with a link", which opens 14.2 on that way. */
@Composable
internal fun NoInvitations(actions: MembersActions) {
    RefreshableLists(onRefresh = actions.onRefresh) {
        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            EmptyState(
                icon = Res.drawable.ic_mail,
                title = stringResource(Res.string.accounts_members_invitations_empty),
                text = stringResource(Res.string.accounts_members_invitations_empty_body),
                modifier = Modifier.fillMaxWidth().testTag("invitations-empty"),
                action = {
                    Button(
                        text = stringResource(Res.string.accounts_members_add_way_invite),
                        onClick = { actions.onAddMember(AddWay.Invite) },
                        leadingIcon = Res.drawable.ic_link,
                    )
                },
            )
        }
    }
}

/** A day as "25 Dec", as the web's invitations list. */
@Composable
private fun shortDate(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    return stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), stringResource(shortMonthName(date.month)))
}
