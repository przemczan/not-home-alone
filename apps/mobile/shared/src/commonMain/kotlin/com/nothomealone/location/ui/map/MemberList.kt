package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.ui.BatteryLevel
import com.nothomealone.location.ui.MemberLineText
import com.nothomealone.location.ui.agoText
import com.nothomealone.location.ui.memberLine
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_map_empty_body
import com.nothomealone.resources.location_map_empty_share
import com.nothomealone.resources.location_map_empty_title
import com.nothomealone.resources.location_map_not_on_map
import com.nothomealone.resources.location_map_on_map
import com.nothomealone.resources.location_map_sharing_with_you
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * Everyone on the member's map, newest first, then those paused or not sharing under "Not on the map"
 * (design 1.1 and 2.1); a row opens the member's card.
 */
@Composable
internal fun MemberList(
    members: MapMembers,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(modifier = modifier.fillMaxSize().testTag("location-members"), contentPadding = PaddingValues(bottom = NhaSpacing.space2)) {
        item(key = "heading") { SharingWithYou(onMapCount = members.onMap.size) }
        items(members.sharing, key = { it.member.id }) { MemberRow(it, now, timeZone, onSelect) }
        if (members.notOnMap.isNotEmpty()) {
            item(key = "not-on-map") { NotOnMapHeading() }
            items(members.notOnMap, key = { it.member.id }) { MemberRow(it, now, timeZone, onSelect) }
        }
    }
}

/** The sheet's head: "Sharing with you", with how many are on the map. */
@Composable
internal fun SharingWithYou(onMapCount: Int) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space12).padding(horizontal = NhaSpacing.space4),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(Res.string.location_map_sharing_with_you),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        if (onMapCount > 0) {
            val onMap = pluralStringResource(Res.plurals.location_map_on_map, onMapCount, onMapCount)
            Badge(text = onMapCount.toString(), modifier = Modifier.clearAndSetSemantics { contentDescription = onMap })
        }
    }
}

@Composable
private fun NotOnMapHeading() {
    Text(
        text = stringResource(Res.string.location_map_not_on_map).uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/**
 * A member's row: avatar, name, where they are or what the member is shown instead, and for those on the map how
 * long ago and their battery. A Child whose location is off, or a phone that stopped sending, shows the time of the
 * last position rather than how long ago (design 2.1).
 */
@Composable
private fun MemberRow(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
) {
    val member = onMap.member
    ListRow(
        title = member.displayName,
        leading = {
            Avatar(
                name = member.displayName,
                color = memberColor(member.colour),
                size = AvatarSize.Md,
                photoUrl = member.avatarUrl,
                modifier = Modifier.alpha(if (onMap.onMap) 1f else NOT_ON_MAP_ALPHA),
            )
        },
        supporting = { MemberLineText(memberLine(onMap, now, timeZone)) },
        trailing = { if (onMap.onMap) WhenAndBattery(onMap, now, timeZone) },
        onClick = { onSelect(member.id) },
        modifier = Modifier.testTag("location-member-${member.id}"),
    )
}

@Composable
private fun WhenAndBattery(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
) {
    val latest = onMap.latest ?: return
    val off = onMap.sharing == SharingState.LocationOff
    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
        Text(
            text =
                if (off || isStale(latest.recordedAt, now)) {
                    recentTime(latest.recordedAt, now, timeZone)
                } else {
                    agoText(latest.recordedAt, now, timeZone)
                },
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            singleLine = true,
        )
        val battery = latest.batteryPercent
        if (!off && battery != null) BatteryLevel(battery)
    }
}

/** Design 2.3: nobody shares with the member yet; sharing their own starts on the Sharing tab. */
@Composable
internal fun NobodySharesYet(onShareMyLocation: () -> Unit) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        SharingWithYou(onMapCount = 0)
        EmptyState(
            icon = Res.drawable.ic_users,
            title = stringResource(Res.string.location_map_empty_title),
            text = stringResource(Res.string.location_map_empty_body),
            modifier = Modifier.fillMaxWidth().testTag("location-empty"),
            action = {
                Button(
                    text = stringResource(Res.string.location_map_empty_share),
                    onClick = onShareMyLocation,
                    variant = ButtonVariant.Secondary,
                )
            },
        )
    }
}

/** Paused or not sharing: their avatar dimmed, as they have no marker. */
private const val NOT_ON_MAP_ALPHA = 0.6f
