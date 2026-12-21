package com.nothomealone.location.sharing

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.auth.MemberRole
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_pause
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.location_sharing_history_title
import com.nothomealone.resources.location_sharing_status_control_info
import com.nothomealone.resources.location_sharing_status_paused
import com.nothomealone.resources.location_sharing_status_view_only
import com.nothomealone.resources.location_sharing_status_view_only_body
import com.nothomealone.resources.location_sharing_temporary_until
import com.nothomealone.resources.location_sharing_temporary_until_stopped
import com.nothomealone.resources.location_sharing_who_sees_nobody
import com.nothomealone.resources.location_your_location_always
import com.nothomealone.resources.location_your_location_check_ins_go_to
import com.nothomealone.resources.location_your_location_check_ins_nobody
import com.nothomealone.resources.location_your_location_doesnt_see
import com.nothomealone.resources.location_your_location_history_kept
import com.nothomealone.resources.location_your_location_history_kept_newest_only
import com.nothomealone.resources.location_your_location_mode_off
import com.nothomealone.resources.location_your_location_mode_on
import com.nothomealone.resources.location_your_location_mode_paused
import com.nothomealone.resources.location_your_location_off
import com.nothomealone.resources.location_your_location_off_body
import com.nothomealone.resources.location_your_location_on
import com.nothomealone.resources.location_your_location_on_body
import com.nothomealone.resources.location_your_location_on_body_nobody
import com.nothomealone.resources.location_your_location_parent_decides
import com.nothomealone.resources.location_your_location_paused_body
import com.nothomealone.resources.location_your_location_sees_you
import com.nothomealone.resources.location_your_location_share_for_awhile
import com.nothomealone.resources.location_your_location_title
import com.nothomealone.resources.location_your_location_who_sees
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * Your location's body under its head (B.3), scrolling: [topCard], your state and its control, then for a member who
 * may edit Location "Who sees you" with "Share for a while…" at its end and "Check-ins go to"; then "Your history".
 */
@Composable
internal fun YourLocationBody(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
    sheets: YourLocationSheets,
    topCard: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(bottom = NhaSpacing.space4),
    ) {
        topCard()
        StateBlock(
            sharing = sharing,
            busy = busy,
            timeZone = timeZone,
            onMode = { mode ->
                when {
                    // Paused again picks another end for the pause.
                    mode == YourLocationMode.Paused -> {
                        scope.launch { sheets.pause.expand() }
                    }

                    // The state already chosen stays as it is: Off again would offer an Undo that turns sharing on.
                    mode == sharing.mode -> {}

                    mode == YourLocationMode.On -> {
                        actions.onTurnOn()
                    }

                    else -> {
                        actions.onTurnOff()
                    }
                }
            },
        )
        if (sharing.canEdit) {
            WhoSeesYou(sharing, busy, timeZone, actions)
            if (!sharing.childWithoutControl) {
                LinkRow(
                    title = stringResource(Res.string.location_your_location_share_for_awhile),
                    icon = Res.drawable.ic_timer,
                    onClick = { scope.launch { sheets.share.expand() } },
                    modifier = Modifier.testTag("location-share-for-a-while"),
                )
            }
        }
        Hairline()
        if (sharing.canEdit) {
            val recipients = sharing.others.filter { it.id in sharing.settings.checkInRecipients }
            ListRow(
                title = stringResource(Res.string.location_your_location_check_ins_go_to),
                supportingText =
                    if (recipients.isEmpty()) stringResource(Res.string.location_your_location_check_ins_nobody) else namesOf(recipients),
                trailing = { ListRowChevron() },
                onClick = { scope.launch { sheets.checkIns.expand() } },
                modifier = Modifier.testTag("location-check-ins"),
            )
        }
        ListRow(
            title = stringResource(Res.string.location_sharing_history_title),
            supportingText = historyKept(sharing.settings.historyDays),
            trailing = { ListRowChevron() },
            onClick = { actions.onOpenHistory(sharing.me.id) },
            modifier = Modifier.testTag("location-your-history"),
        )
    }
}

/**
 * The design's `.state-block`: the state's tile, its title and the line under it, then the On / Paused / Off control.
 * A Child without control reads "A parent decides this for you" instead; a member with view only gets neither.
 */
@Composable
private fun StateBlock(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    onMode: (YourLocationMode) -> Unit,
) {
    val labels =
        mapOf(
            YourLocationMode.On to stringResource(Res.string.location_your_location_mode_on),
            YourLocationMode.Paused to stringResource(Res.string.location_your_location_mode_paused),
            YourLocationMode.Off to stringResource(Res.string.location_your_location_mode_off),
        )
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space1Point5, bottom = NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
            StateTile(sharing)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                Text(
                    text = stateTitle(sharing, timeZone),
                    style = NhaTheme.typography.cardTitle,
                    color = NhaTheme.colors.foreground,
                    modifier = Modifier.semantics { heading() },
                )
                Text(text = stateBody(sharing), style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
            }
        }
        // A member with view only doesn't share, so has nothing to control.
        if (!sharing.canEdit) return@Column
        when {
            sharing.childWithoutControl -> {
                IconLine(
                    icon = Res.drawable.ic_lock,
                    text = stringResource(Res.string.location_your_location_parent_decides),
                    color = NhaTheme.colors.mutedForeground,
                    modifier = Modifier.testTag("location-parent-decides"),
                )
            }

            else -> {
                SegmentedControl(
                    options = YourLocationMode.entries,
                    selected = sharing.mode,
                    onSelectedChange = onMode,
                    optionLabel = { labels.getValue(it) },
                    enabled = !busy,
                    modifier = Modifier.testTag("location-your-mode"),
                )
                // A Child a Parent lets decide is reminded what their Parents see (design 3.9), as the web's page says.
                if (sharing.childWithControl) {
                    IconLine(
                        icon = Res.drawable.ic_info,
                        text = stringResource(Res.string.location_sharing_status_control_info),
                        color = NhaTheme.colors.mutedForeground,
                        modifier = Modifier.testTag("location-control-info"),
                    )
                }
            }
        }
    }
}

/** The design's `.state-ic`: a 40 dp circle in the state's tint with its icon. */
@Composable
private fun StateTile(sharing: YourSharing) {
    val colors = NhaTheme.colors
    val (icon, tint) =
        when {
            !sharing.canEdit -> Res.drawable.ic_eye_off to (colors.neutralSubtle to colors.neutralForeground)
            sharing.mode == YourLocationMode.Off -> Res.drawable.ic_eye_off to (colors.neutralSubtle to colors.neutralForeground)
            sharing.mode == YourLocationMode.Paused -> Res.drawable.ic_circle_pause to (colors.warningSubtle to colors.warningForeground)
            else -> Res.drawable.ic_share_2 to (colors.successSubtle to colors.successForeground)
        }
    Box(modifier = Modifier.size(NhaSpacing.space10).background(tint.first, CircleShape), contentAlignment = Alignment.Center) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = tint.second)
    }
}

@Composable
private fun stateTitle(
    sharing: YourSharing,
    timeZone: TimeZone,
): String {
    val pausedUntil = sharing.pausedUntil
    return when {
        !sharing.canEdit -> stringResource(Res.string.location_sharing_status_view_only)
        sharing.mode == YourLocationMode.Off -> stringResource(Res.string.location_your_location_off)
        pausedUntil != null -> stringResource(Res.string.location_sharing_status_paused, untilText(pausedUntil, sharing.now, timeZone))
        else -> stringResource(Res.string.location_your_location_on)
    }
}

@Composable
private fun stateBody(sharing: YourSharing): String {
    val seeing = sharing.alreadySeeing.size
    return when {
        !sharing.canEdit -> stringResource(Res.string.location_sharing_status_view_only_body)
        sharing.mode == YourLocationMode.Off -> stringResource(Res.string.location_your_location_off_body)
        sharing.mode == YourLocationMode.Paused -> stringResource(Res.string.location_your_location_paused_body)
        seeing == 0 -> stringResource(Res.string.location_your_location_on_body_nobody)
        else -> pluralStringResource(Res.plurals.location_your_location_on_body, seeing, seeing)
    }
}

/** How someone sees the member, as their "Who sees you" row says it. */
private sealed interface Seeing {
    /** A Parent of a Child without control, locked on. */
    data object Always : Seeing

    data object Chosen : Seeing

    /** For a while, until [until] or until the member ends [shareId]. */
    data class ForAWhile(
        val shareId: String,
        val until: Instant?,
    ) : Seeing

    data object Not : Seeing
}

private fun YourSharing.seeingOf(member: Member): Seeing {
    val share = temporaryShares.firstOrNull { member.id in it.memberIds }
    return when {
        childWithoutControl && member.role == MemberRole.Parent -> Seeing.Always
        member.id in settings.shareWith -> Seeing.Chosen
        share != null -> Seeing.ForAWhile(share.id, share.until)
        else -> Seeing.Not
    }
}

/**
 * "Who sees you" (B.3): one row per member with a switch, "Sees you", "Until 18:00" or "Doesn't see you" under the
 * name; a Child without control's Parents show a lock and "Always" with no switch. Turning off someone who sees the
 * member for a while ends that share. The switches rest while the member's location is off.
 */
@Composable
private fun WhoSeesYou(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
) {
    OverLine(stringResource(Res.string.location_your_location_who_sees))
    if (sharing.others.isEmpty()) {
        Text(
            text = stringResource(Res.string.location_sharing_who_sees_nobody),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        )
    }
    sharing.others.forEach { member ->
        val seeing = sharing.seeingOf(member)
        ListRow(
            title = member.displayName,
            leading = { MemberAvatar(member, AvatarSize.Sm) },
            supporting = { SeeingLine(seeing, sharing, timeZone) },
            trailing =
                if (seeing == Seeing.Always) {
                    null
                } else {
                    {
                        Switch(
                            checked = seeing != Seeing.Not,
                            onCheckedChange = { on ->
                                if (seeing is Seeing.ForAWhile && !on) {
                                    actions.onEndTemporaryShare(seeing.shareId)
                                } else {
                                    actions.onShareWith(member.id, on)
                                }
                            },
                            label = member.displayName,
                            enabled = !busy && !sharing.stopped,
                            showLabel = false,
                            modifier = Modifier.testTag("location-share-with-${member.id}"),
                        )
                    }
                },
            modifier = Modifier.testTag("location-who-sees-${member.id}"),
        )
    }
}

@Composable
private fun SeeingLine(
    seeing: Seeing,
    sharing: YourSharing,
    timeZone: TimeZone,
) {
    val colors = NhaTheme.colors
    when (seeing) {
        Seeing.Always -> {
            IconLine(Res.drawable.ic_lock, stringResource(Res.string.location_your_location_always), colors.mutedForeground)
        }

        Seeing.Chosen -> {
            SmallText(stringResource(Res.string.location_your_location_sees_you), colors.successForeground)
        }

        is Seeing.ForAWhile -> {
            val until = seeing.until
            val text =
                if (until == null) {
                    stringResource(Res.string.location_sharing_temporary_until_stopped)
                } else {
                    stringResource(Res.string.location_sharing_temporary_until, untilText(until, sharing.now, timeZone))
                }
            IconLine(Res.drawable.ic_timer, text, colors.mutedForeground)
        }

        Seeing.Not -> {
            SmallText(stringResource(Res.string.location_your_location_doesnt_see), colors.mutedForeground)
        }
    }
}

/** A line of small text with a 14 dp icon before it, as the design's `.lockt`. */
@Composable
private fun IconLine(
    icon: DrawableResource,
    text: String,
    color: Color,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space3Point5, tint = color)
        SmallText(text, color)
    }
}

@Composable
private fun SmallText(
    text: String,
    color: Color,
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = color)
}

/** The design's `.row.link`: a 32 dp round icon, the title and a chevron, opening what it names. */
@Composable
private fun LinkRow(
    title: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ListRow(
        title = title,
        leading = {
            Box(
                modifier = Modifier.size(NhaSpacing.space8).background(NhaTheme.colors.secondary, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4Point5, tint = NhaTheme.colors.mutedForeground)
            }
        },
        trailing = { ListRowChevron() },
        onClick = onClick,
        modifier = modifier,
    )
}

/** The design's `.over-line`: a section's name in small mono capitals. */
@Composable
private fun OverLine(text: String) {
    Text(
        text = text.uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2Point5, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/** The design's `.hair`: a line between the list and the rows under it. */
@Composable
private fun Hairline() {
    Box(
        modifier =
            Modifier
                .padding(top = NhaSpacing.space1)
                .fillMaxWidth()
                .height(NhaBorderWidth.borderWidth)
                .background(NhaTheme.colors.border),
    )
}

@Composable
private fun historyKept(historyDays: Int): String =
    if (historyDays == 0) {
        stringResource(Res.string.location_your_location_history_kept_newest_only)
    } else {
        pluralStringResource(Res.plurals.location_your_location_history_kept, historyDays, historyDays)
    }

/** Blocks the shape of Your location while it first loads (design 11.1). */
@Composable
internal fun YourLocationSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.location_your_location_title)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space24))
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space24 * 2))
        }
    }
}
