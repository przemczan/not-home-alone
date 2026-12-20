package com.nothomealone.location.ui.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import com.nothomealone.members.Member
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_check_in_open
import com.nothomealone.resources.location_map_empty_body
import com.nothomealone.resources.location_map_empty_share
import com.nothomealone.resources.location_map_empty_title
import com.nothomealone.resources.location_map_not_on_map
import com.nothomealone.resources.location_map_on_map
import com.nothomealone.resources.location_map_sharing_with_you
import com.nothomealone.resources.location_phone_you_title
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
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
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * Everyone on the member's map, newest first, then those paused or not sharing under "Not on the map"
 * (design 1.1 and 2.1), under the sheet's head; a row opens the member's card. The member isn't a row: they are the
 * first chip and their own dot (location-fixes design 1.2).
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
        items(members.sharing, key = { it.member.id }) { MemberRow(it, now, timeZone, onSelect) }
        if (members.notOnMap.isNotEmpty()) {
            item(key = "not-on-map") { NotOnMapHeading() }
            items(members.notOnMap, key = { it.member.id }) { MemberRow(it, now, timeZone, onSelect) }
        }
    }
}

/**
 * The sheet's head at every stop of the list: "Sharing with you", with how many are on the map, and Check in at its
 * right (location-fixes design 1.4) when [onCheckIn] is given.
 */
@Composable
internal fun SharingWithYou(
    onMapCount: Int,
    onCheckIn: (() -> Unit)? = null,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space3),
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
        Spacer(modifier = Modifier.weight(1f))
        if (onCheckIn != null) {
            Button(
                text = stringResource(Res.string.location_check_in_open),
                onClick = onCheckIn,
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_map_pin,
                modifier = Modifier.testTag("location-check-in"),
            )
        }
    }
}

/**
 * The sheet at its lowest stop (location-fixes design 1.1): one row of chips, [you] first, then everyone on the map,
 * newest first, each with how long ago their position is; a chip opens that member's card.
 */
@Composable
internal fun MemberChips(
    members: MapMembers,
    you: YourDot?,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
) {
    LazyRow(
        modifier = Modifier.fillMaxWidth().testTag("location-chips"),
        contentPadding = PaddingValues(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space1Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        val yours = members.you
        if (yours != null && you != null) {
            item(key = yours.member.id) {
                MemberChip(
                    member = yours.member,
                    name = stringResource(Res.string.location_phone_you_title),
                    recordedAt = you.recordedAt,
                    dimmed = !you.seenByFamily,
                    you = true,
                    now = now,
                    timeZone = timeZone,
                    onSelect = onSelect,
                )
            }
        }
        items(members.onMap, key = { it.member.id }) { onMap ->
            MemberChip(
                member = onMap.member,
                name = onMap.member.displayName,
                recordedAt = onMap.latest?.recordedAt,
                dimmed = false,
                you = false,
                now = now,
                timeZone = timeZone,
                onSelect = onSelect,
            )
        }
    }
}

/** A chip of the lowest stop: the member's avatar, their name and how long ago; the member's own ringed in their colour. */
@Composable
private fun MemberChip(
    member: Member,
    name: String,
    recordedAt: Instant?,
    dimmed: Boolean,
    you: Boolean,
    now: Instant,
    timeZone: TimeZone,
    onSelect: (memberId: String) -> Unit,
) {
    val colors = NhaTheme.colors
    val colour = memberColor(member.colour)
    val shape = RoundedCornerShape(NhaRadius.full)
    Row(
        modifier =
            Modifier
                .height(NhaSpacing.space12)
                .clip(shape)
                .background(colors.card)
                .border(NhaBorderWidth.borderWidth, if (you) colour.color.copy(alpha = YOUR_CHIP_BORDER_ALPHA) else colors.border, shape)
                .tappable { onSelect(member.id) }
                .padding(start = NhaSpacing.space1Point5, end = NhaSpacing.space3Point5)
                .testTag("location-chip-${member.id}"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(
            name = member.displayName,
            color = colour,
            size = AvatarSize.Sm,
            photoUrl = member.avatarUrl,
            modifier = Modifier.alpha(if (dimmed) NOT_ON_MAP_ALPHA else 1f),
        )
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.spacePx)) {
            Text(text = name, style = NhaTheme.typography.label, color = colors.foreground, singleLine = true)
            if (recordedAt != null) {
                Text(
                    text = agoText(recordedAt, now, timeZone),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                    singleLine = true,
                )
            }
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

/** The member's own chip's border: their colour, toned down to sit with the others'. */
private const val YOUR_CHIP_BORDER_ALPHA = 0.45f
