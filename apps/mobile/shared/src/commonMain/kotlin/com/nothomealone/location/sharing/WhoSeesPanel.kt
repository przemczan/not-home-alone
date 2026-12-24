package com.nothomealone.location.sharing

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.location_phone_family_map_not_sharing
import com.nothomealone.resources.location_phone_sharing_who_sees_where
import com.nothomealone.resources.location_phone_sharing_with_someone_off
import com.nothomealone.resources.location_sharing_temporary_title
import com.nothomealone.resources.location_sharing_temporary_until
import com.nothomealone.resources.location_sharing_temporary_until_stopped
import com.nothomealone.resources.location_sharing_who_sees_nobody
import com.nothomealone.resources.location_your_location_who_sees
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** Who sees you: a switch for each member, saved at once, and [onShareForAWhile] for someone who is off. */
@Composable
internal fun whoSeesPanel(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
    onShareForAWhile: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_your_location_who_sees)
    return DockPanel(key = "who-sees-you", title = title, onClose = onClose) {
        PanelTitle(
            title,
            supporting =
                stringResource(
                    // The switches rest then.
                    if (sharing.stopped) {
                        Res.string.location_phone_family_map_not_sharing
                    } else {
                        Res.string.location_phone_sharing_who_sees_where
                    },
                ),
        )
        if (sharing.others.isEmpty()) PanelText(stringResource(Res.string.location_sharing_who_sees_nobody))
        WhoSeesRows(sharing, busy, timeZone, actions)
        if (sharing.shareForAWhileCandidates.isNotEmpty()) {
            ShareForAWhileRow(closeThen(onShareForAWhile), supporting = stringResource(Res.string.location_phone_sharing_with_someone_off))
        }
    }
}

@Composable
internal fun ShareForAWhileRow(
    onClick: () -> Unit,
    supporting: String? = null,
) {
    OptionRow(
        text = stringResource(Res.string.location_sharing_temporary_title),
        icon = Res.drawable.ic_timer,
        supporting = supporting,
        onClick = onClick,
    )
}

/**
 * A switch for each member the member chooses about. One who sees them only for a while says until when, and turning
 * that off ends it for them alone. The switches rest while the member's location is off.
 */
@Composable
internal fun WhoSeesRows(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
) {
    sharing.choosable.forEach { member ->
        val chosen = member.id in sharing.settings.shareWith
        val share = sharing.temporaryShares.firstOrNull { member.id in it.memberIds }.takeUnless { chosen }
        OptionSwitchRow(
            text = member.displayName,
            checked = chosen || share != null,
            onCheckedChange = { on ->
                if (share != null) actions.onStopSharingForAWhile(member.id) else actions.onShareWith(member.id, on)
            },
            lead = { MemberAvatar(member, AvatarSize.Sm) },
            supporting = share?.let { shareEndText(it, sharing.now, timeZone) },
            enabled = !busy && !sharing.stopped,
            modifier = Modifier.testTag("location-share-with-${member.id}"),
        )
    }
}

/** "Until 18:00", or "Until you stop". */
@Composable
private fun shareEndText(
    share: TemporaryShare,
    now: Instant,
    timeZone: TimeZone,
): String {
    val until = share.until ?: return stringResource(Res.string.location_sharing_temporary_until_stopped)
    return stringResource(Res.string.location_sharing_temporary_until, untilText(until, now, timeZone))
}
