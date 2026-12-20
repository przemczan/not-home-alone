package com.nothomealone.location.sharing

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.location.phone.joinNames
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_pause
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_play
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_sharing_phone_sends
import com.nothomealone.resources.location_phone_sharing_with_parents_body
import com.nothomealone.resources.location_phone_sharing_with_parents_body_nobody
import com.nothomealone.resources.location_sharing_check_ins_description
import com.nothomealone.resources.location_sharing_check_ins_title
import com.nothomealone.resources.location_sharing_history_delete
import com.nothomealone.resources.location_sharing_history_kept
import com.nothomealone.resources.location_sharing_history_kept_newest_only
import com.nothomealone.resources.location_sharing_history_title
import com.nothomealone.resources.location_sharing_pause
import com.nothomealone.resources.location_sharing_resume
import com.nothomealone.resources.location_sharing_share_again
import com.nothomealone.resources.location_sharing_status_control_info
import com.nothomealone.resources.location_sharing_status_paused
import com.nothomealone.resources.location_sharing_status_paused_body
import com.nothomealone.resources.location_sharing_status_paused_body_nobody
import com.nothomealone.resources.location_sharing_status_sharing_with
import com.nothomealone.resources.location_sharing_status_sharing_with_nobody
import com.nothomealone.resources.location_sharing_status_sharing_with_nobody_body
import com.nothomealone.resources.location_sharing_status_stopped
import com.nothomealone.resources.location_sharing_status_stopped_body
import com.nothomealone.resources.location_sharing_status_stopped_body_nobody
import com.nothomealone.resources.location_sharing_status_view_only
import com.nothomealone.resources.location_sharing_status_view_only_body
import com.nothomealone.resources.location_sharing_status_with_parents
import com.nothomealone.resources.location_sharing_status_you_decide
import com.nothomealone.resources.location_sharing_stop
import com.nothomealone.resources.location_sharing_temporary_end
import com.nothomealone.resources.location_sharing_temporary_open
import com.nothomealone.resources.location_sharing_temporary_title
import com.nothomealone.resources.location_sharing_temporary_until
import com.nothomealone.resources.location_sharing_temporary_until_stopped
import com.nothomealone.resources.location_sharing_who_sees_description
import com.nothomealone.resources.location_sharing_who_sees_description_stopped
import com.nothomealone.resources.location_sharing_who_sees_no_other_children
import com.nothomealone.resources.location_sharing_who_sees_nobody
import com.nothomealone.resources.location_sharing_who_sees_other_children
import com.nothomealone.resources.location_sharing_who_sees_other_children_description
import com.nothomealone.resources.location_sharing_who_sees_title
import com.nothomealone.resources.location_sharing_who_sees_title_stopped
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CardHeader
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The status card's look: the state icon and its tone (the design's `.state-ic`). */
private enum class StatusTone { Sharing, Paused, Off, Parents }

/** What the status card says: its icon and tone, its title and the line under it. */
private class Status(
    val icon: DrawableResource,
    val tone: StatusTone,
    val title: String,
    val body: String,
)

/**
 * Whether the member shares now and with whom, with Pause and "Stop sharing", "Resume sharing" or "Share again"
 * (design 3.1, 3.3 and 3.7). A Child without control is told a parent decides, with no buttons; so is a member
 * with view only, who sees the map without sharing. Pausing or stopping a share with nobody changes nothing.
 */
@Composable
internal fun StatusCard(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onStop: () -> Unit,
    onShareAgain: () -> Unit,
) {
    val pausedUntil = sharing.pausedUntil
    val status = status(sharing, timeZone)
    Card(modifier = Modifier.fillMaxWidth().testTag("location-sharing-status")) {
        Column(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4)) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                StateIcon(status.icon, status.tone)
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                    Text(
                        text = status.title,
                        style = NhaTheme.typography.cardTitle,
                        color = NhaTheme.colors.foreground,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(text = status.body, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
                }
            }
            // The buttons take the card's width, so both fit on a phone's row.
            if (sharing.canEdit && !sharing.childWithoutControl) {
                StatusButtons(
                    stopped = sharing.stopped,
                    paused = pausedUntil != null,
                    sharesWithAnyone = sharing.seeing.isNotEmpty(),
                    busy = busy,
                    onPause = onPause,
                    onResume = onResume,
                    onStop = onStop,
                    onShareAgain = onShareAgain,
                )
            }
        }
    }
}

@Composable
private fun status(
    sharing: YourSharing,
    timeZone: TimeZone,
): Status {
    val chosen = sharing.chosen
    val names = namesOf(chosen)
    val pausedUntil = sharing.pausedUntil
    return when {
        !sharing.canEdit -> {
            Status(
                icon = Res.drawable.ic_eye_off,
                tone = StatusTone.Off,
                title = stringResource(Res.string.location_sharing_status_view_only),
                body = stringResource(Res.string.location_sharing_status_view_only_body),
            )
        }

        sharing.childWithoutControl -> {
            val parents = sharing.parents
            Status(
                icon = Res.drawable.ic_users,
                tone = StatusTone.Parents,
                title = stringResource(Res.string.location_sharing_status_with_parents),
                body =
                    if (parents.isEmpty()) {
                        stringResource(Res.string.location_phone_sharing_with_parents_body_nobody)
                    } else {
                        pluralStringResource(Res.plurals.location_phone_sharing_with_parents_body, parents.size, namesOf(parents))
                    },
            )
        }

        sharing.stopped -> {
            Status(
                icon = Res.drawable.ic_eye_off,
                tone = StatusTone.Off,
                title = stringResource(Res.string.location_sharing_status_stopped),
                body =
                    if (chosen.isEmpty()) {
                        stringResource(Res.string.location_sharing_status_stopped_body_nobody)
                    } else {
                        pluralStringResource(Res.plurals.location_sharing_status_stopped_body, chosen.size, names)
                    },
            )
        }

        pausedUntil != null -> {
            val time = untilText(pausedUntil, sharing.now, timeZone)
            Status(
                icon = Res.drawable.ic_circle_pause,
                tone = StatusTone.Paused,
                title = stringResource(Res.string.location_sharing_status_paused, time),
                body =
                    if (chosen.isEmpty()) {
                        stringResource(Res.string.location_sharing_status_paused_body_nobody)
                    } else {
                        pluralStringResource(Res.plurals.location_sharing_status_paused_body, chosen.size, names, time)
                    },
            )
        }

        else -> {
            val lines =
                listOfNotNull(
                    stringResource(Res.string.location_sharing_status_sharing_with_nobody_body).takeIf { chosen.isEmpty() },
                    stringResource(Res.string.location_sharing_status_you_decide).takeIf { sharing.childWithControl },
                    stringResource(Res.string.location_phone_sharing_phone_sends),
                )
            Status(
                icon = Res.drawable.ic_share_2,
                tone = StatusTone.Sharing,
                title =
                    if (chosen.isEmpty()) {
                        stringResource(Res.string.location_sharing_status_sharing_with_nobody)
                    } else {
                        stringResource(Res.string.location_sharing_status_sharing_with, names)
                    },
                body = lines.joinToString(" "),
            )
        }
    }
}

/** The design's `.state-ic`: a 40 dp circle in the state's tint with its icon. */
@Composable
private fun StateIcon(
    icon: DrawableResource,
    tone: StatusTone,
) {
    val colors = NhaTheme.colors
    val (background, foreground) =
        when (tone) {
            StatusTone.Sharing -> colors.successSubtle to colors.successForeground
            StatusTone.Paused -> colors.warningSubtle to colors.warningForeground
            StatusTone.Off -> colors.neutralSubtle to colors.neutralForeground
            StatusTone.Parents -> colors.brandSubtle to colors.brandSubtleForeground
        }
    Box(
        modifier = Modifier.size(NhaSpacing.space10).background(background, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = foreground)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StatusButtons(
    stopped: Boolean,
    paused: Boolean,
    sharesWithAnyone: Boolean,
    busy: Boolean,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onStop: () -> Unit,
    onShareAgain: () -> Unit,
) {
    // Pausing or stopping a share with nobody changes nothing anyone sees.
    if (!stopped && !paused && !sharesWithAnyone) return
    FlowRow(
        modifier = Modifier.padding(top = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        when {
            stopped -> {
                Button(
                    text = stringResource(Res.string.location_sharing_share_again),
                    onClick = onShareAgain,
                    leadingIcon = Res.drawable.ic_play,
                    enabled = !busy,
                )
            }

            paused -> {
                Button(
                    text = stringResource(Res.string.location_sharing_resume),
                    onClick = onResume,
                    leadingIcon = Res.drawable.ic_play,
                    enabled = !busy,
                )
                StopButton(busy, onStop)
            }

            else -> {
                Button(
                    text = stringResource(Res.string.location_sharing_pause),
                    onClick = onPause,
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_pause,
                    enabled = !busy,
                )
                StopButton(busy, onStop)
            }
        }
    }
}

@Composable
private fun StopButton(
    busy: Boolean,
    onStop: () -> Unit,
) {
    Button(text = stringResource(Res.string.location_sharing_stop), onClick = onStop, variant = ButtonVariant.Ghost, enabled = !busy)
}

/** Design 3.9: a Child who decides is reminded that their Parents see a pause or a stop, never nothing. */
@Composable
internal fun ControlInfo() {
    Alert(text = stringResource(Res.string.location_sharing_status_control_info))
}

/**
 * "Who sees you" (design 3.1): a switch per member, off until the member chooses; kept as set while stopped, when
 * the switches rest. A Child without control chooses only about the other Children (3.7).
 */
@Composable
internal fun WhoSeesYouCard(
    sharing: YourSharing,
    busy: Boolean,
    onShareWith: (memberId: String, on: Boolean) -> Unit,
) {
    val title: StringResource
    val description: StringResource
    when {
        sharing.childWithoutControl -> {
            title = Res.string.location_sharing_who_sees_other_children
            description = Res.string.location_sharing_who_sees_other_children_description
        }

        sharing.stopped -> {
            title = Res.string.location_sharing_who_sees_title_stopped
            description = Res.string.location_sharing_who_sees_description_stopped
        }

        else -> {
            title = Res.string.location_sharing_who_sees_title
            description = Res.string.location_sharing_who_sees_description
        }
    }
    SharingCard(title = stringResource(title), description = stringResource(description)) {
        val choosable = sharing.choosable
        if (choosable.isEmpty()) {
            val nobody =
                if (sharing.childWithoutControl) {
                    Res.string.location_sharing_who_sees_no_other_children
                } else {
                    Res.string.location_sharing_who_sees_nobody
                }
            CardText(stringResource(nobody))
        }
        choosable.forEach { member ->
            ListRow(
                title = member.displayName,
                leading = { MemberAvatar(member, AvatarSize.Sm) },
                trailing = {
                    Switch(
                        checked = member.id in sharing.settings.shareWith,
                        onCheckedChange = { on -> onShareWith(member.id, on) },
                        label = member.displayName,
                        enabled = !busy && !sharing.stopped,
                        showLabel = false,
                        modifier = Modifier.testTag("location-share-with-${member.id}"),
                    )
                },
            )
        }
    }
}

/**
 * "Share for a while" (design 3.1 and 3.4): each temporary share that hasn't ended, with its members, until when
 * and End; and the button that opens the sheet to start one.
 */
@Composable
internal fun TemporarySharesCard(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    onEnd: (shareId: String) -> Unit,
    onOpen: () -> Unit,
) {
    SharingCard(title = stringResource(Res.string.location_sharing_temporary_title)) {
        sharing.temporaryShares.forEach { share ->
            val members = sharing.others.filter { it.id in share.memberIds }
            val until = share.until
            ListRow(
                title = namesOf(members),
                supportingText =
                    if (until == null) {
                        stringResource(Res.string.location_sharing_temporary_until_stopped)
                    } else {
                        stringResource(Res.string.location_sharing_temporary_until, untilText(until, sharing.now, timeZone))
                    },
                leading = members.firstOrNull()?.let { first -> { MemberAvatar(first, AvatarSize.Sm) } },
                trailing = {
                    Button(
                        text = stringResource(Res.string.location_sharing_temporary_end),
                        onClick = { onEnd(share.id) },
                        variant = ButtonVariant.Ghost,
                        enabled = !busy,
                        modifier = Modifier.testTag("location-end-share-${share.id}"),
                    )
                },
            )
        }
        Button(
            text = stringResource(Res.string.location_sharing_temporary_open),
            onClick = onOpen,
            variant = ButtonVariant.Secondary,
            leadingIcon = Res.drawable.ic_timer,
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("location-share-for-a-while"),
        )
    }
}

/** "Check-ins" (design 3.1): whom the member's check-ins go to unless they pick others, as chips. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CheckInsCard(
    sharing: YourSharing,
    busy: Boolean,
    onCheckInRecipient: (memberId: String, picked: Boolean) -> Unit,
) {
    SharingCard(
        title = stringResource(Res.string.location_sharing_check_ins_title),
        description = stringResource(Res.string.location_sharing_check_ins_description),
    ) {
        if (sharing.others.isEmpty()) {
            CardText(stringResource(Res.string.location_sharing_who_sees_nobody))
        } else {
            FlowRow(
                modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space4),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                sharing.others.forEach { member ->
                    MemberChip(
                        member = member,
                        selected = member.id in sharing.settings.checkInRecipients,
                        enabled = !busy,
                        onSelectedChange = { picked -> onCheckInRecipient(member.id, picked) },
                    )
                }
            }
        }
    }
}

/** "Your history" (design 3.1 and 3.5): how long the family keeps it, and the member deleting their own. */
@Composable
internal fun HistoryCard(
    historyDays: Int,
    onDelete: () -> Unit,
) {
    SharingCard(
        title = stringResource(Res.string.location_sharing_history_title),
        description =
            if (historyDays == 0) {
                stringResource(Res.string.location_sharing_history_kept_newest_only)
            } else {
                pluralStringResource(Res.plurals.location_sharing_history_kept, historyDays, historyDays)
            },
    ) {
        Button(
            text = stringResource(Res.string.location_sharing_history_delete),
            onClick = onDelete,
            variant = ButtonVariant.DangerGhost,
            leadingIcon = Res.drawable.ic_trash_2,
            modifier =
                Modifier
                    .padding(
                        start = NhaSpacing.space2,
                        end = NhaSpacing.space4,
                        bottom = NhaSpacing.space2,
                    ).testTag("location-delete-history"),
        )
    }
}

/** A card of the tab: its title, an optional [description] under it, and its [content]. */
@Composable
private fun SharingCard(
    title: String,
    description: String? = null,
    content: @Composable () -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        CardHeader(title = title)
        description?.let { CardText(it) }
        content()
    }
}

/** A line of muted text in a card, padded as its header. */
@Composable
private fun CardText(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space3),
    )
}

@Composable
internal fun MemberAvatar(
    member: Member,
    size: AvatarSize,
) {
    Avatar(name = member.displayName, color = memberColor(member.colour), size = size, photoUrl = member.avatarUrl)
}

/** A member to pick, as a chip with their avatar: whom check-ins go to, or whom to share with for a while. */
@Composable
internal fun MemberChip(
    member: Member,
    selected: Boolean,
    onSelectedChange: (Boolean) -> Unit,
    enabled: Boolean = true,
) {
    Chip(
        text = member.displayName,
        selected = selected,
        onSelectedChange = onSelectedChange,
        enabled = enabled,
        leading = { MemberAvatar(member, AvatarSize.Xs) },
        modifier = Modifier.testTag("location-chip-${member.id}"),
    )
}

/** [members]' names as the language lists them: "Tomek and Ewa". */
@Composable
internal fun namesOf(members: List<Member>): String =
    joinNames(members.map { it.displayName }) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }
