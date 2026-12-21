package com.nothomealone.location.ui.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.ui.BatteryLevel
import com.nothomealone.location.ui.MemberLineText
import com.nothomealone.location.ui.memberLine
import com.nothomealone.location.ui.shortAgoText
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_map_empty_body
import com.nothomealone.resources.location_map_empty_share
import com.nothomealone.resources.location_map_empty_title
import com.nothomealone.resources.location_map_not_on_map
import com.nothomealone.resources.location_states_paused
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.tappable
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * B.1's Family list, at the sheet's middle and top stops: everyone on the member's map, newest first, then those
 * paused or not sharing, dimmed, under "Not on the map" (design 2.1); a row opens the person's card. The member isn't
 * a row: they are their own dot and the capsule.
 */
@Composable
internal fun MemberList(
    members: MapMembers,
    places: List<Place>,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(modifier = modifier.fillMaxSize().testTag("location-members"), contentPadding = PaddingValues(bottom = NhaSpacing.space2)) {
        items(members.sharing, key = { it.member.id }) { MemberRow(it, places, now, timeZone, onSelect) }
        if (members.notOnMap.isNotEmpty()) {
            item(key = "not-on-map") { NotOnMapHeading() }
            items(members.notOnMap, key = { it.member.id }) { MemberRow(it, places, now, timeZone, onSelect) }
        }
    }
}

/**
 * B.1's lowest stop: one row of chips, everyone on the map newest first, each with how long ago their position is,
 * then those paused or not sharing, dimmed, saying so; a chip opens that person's card.
 */
@Composable
internal fun MemberChips(
    members: MapMembers,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
) {
    LazyRow(
        modifier = Modifier.fillMaxWidth().testTag("location-chips"),
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        items(members.sharing + members.notOnMap, key = { it.member.id }) { onMap ->
            MemberChip(onMap, now, timeZone, onSelect)
        }
    }
}

/** A chip of the lowest stop: the person's avatar, their name and how long ago, or "Paused" or "Not sharing" dimmed. */
@Composable
private fun MemberChip(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
) {
    val colors = NhaTheme.colors
    val member = onMap.member
    val shape = RoundedCornerShape(NhaRadius.full)
    val recordedAt = onMap.latest?.recordedAt?.takeIf { onMap.onMap }
    Row(
        modifier =
            Modifier
                .height(NhaSpacing.space12)
                .clip(shape)
                .background(colors.card)
                .border(NhaBorderWidth.borderWidth, colors.border, shape)
                .tappable { onSelect(member.id) }
                .padding(start = NhaSpacing.space1Point5, end = NhaSpacing.space3Point5)
                .testTag("location-chip-${member.id}"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            size = AvatarSize.Sm,
            photoUrl = member.avatarUrl,
            modifier = Modifier.alpha(if (onMap.notOnMap) NOT_ON_MAP_ALPHA else 1f),
        )
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.spacePx)) {
            Text(
                text = member.displayName,
                style = NhaTheme.typography.label,
                color = if (onMap.notOnMap) colors.mutedForeground else colors.foreground,
                singleLine = true,
            )
            Text(
                text =
                    when {
                        recordedAt != null -> shortAgoText(recordedAt, now, timeZone)
                        onMap.sharing == SharingState.Paused -> stringResource(Res.string.location_states_paused)
                        else -> memberLine(onMap, now, timeZone).text
                    },
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
                singleLine = true,
            )
        }
    }
}

/** The design's `.over-line`: "NOT ON THE MAP". */
@Composable
private fun NotOnMapHeading() {
    Text(
        text = stringResource(Res.string.location_map_not_on_map).uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2Point5, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/**
 * A person's row (B.1's `.mrow`): avatar, name, "At School" with the place's icon or "near Chmielna", and at the end
 * how long ago and their battery; one paused or not sharing dimmed, saying so. A Child whose location is off, or a
 * phone that stopped sending, shows the time of the last position rather than how long ago (design 2.1).
 */
@Composable
private fun MemberRow(
    onMap: MemberOnMap,
    places: List<Place>,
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
            )
        },
        supporting = { MemberLineText(memberLine(onMap, now, timeZone, places)) },
        trailing = { if (onMap.onMap) WhenAndBattery(onMap, now, timeZone) },
        onClick = { onSelect(member.id) },
        modifier = Modifier.alpha(if (onMap.notOnMap) NOT_ON_MAP_ALPHA else 1f).testTag("location-member-${member.id}"),
    )
}

/** "3 min" over the battery, at a row's end. */
@Composable
private fun WhenAndBattery(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
) {
    val latest = onMap.latest ?: return
    val off = onMap.sharing == SharingState.LocationOff
    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Text(
            text =
                if (off || isStale(latest.recordedAt, now)) {
                    recentTime(latest.recordedAt, now, timeZone)
                } else {
                    shortAgoText(latest.recordedAt, now, timeZone)
                },
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.subtleForeground,
            singleLine = true,
        )
        val battery = latest.batteryPercent
        if (!off && battery != null) BatteryLevel(battery)
    }
}

/** Design 2.3: nobody shares with the member yet; sharing their own starts in Your location. */
@Composable
internal fun NobodySharesYet(onShareMyLocation: () -> Unit) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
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

/** Paused or not sharing: dimmed, as they have no marker. */
private const val NOT_ON_MAP_ALPHA = 0.6f
