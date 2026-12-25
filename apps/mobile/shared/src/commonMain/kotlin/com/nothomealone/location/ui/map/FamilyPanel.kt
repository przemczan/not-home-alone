package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.ui.BatteryLevel
import com.nothomealone.location.ui.memberLine
import com.nothomealone.location.ui.shortAgoText
import com.nothomealone.location.ui.whereaboutsText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_low
import com.nothomealone.resources.location_map_empty_body
import com.nothomealone.resources.location_map_empty_title
import com.nothomealone.resources.location_map_load_failed
import com.nothomealone.resources.location_map_not_on_map
import com.nothomealone.resources.location_phone_family_map_everyone
import com.nothomealone.resources.location_phone_family_map_family
import com.nothomealone.resources.location_phone_family_map_getting
import com.nothomealone.resources.location_phone_family_map_low_battery
import com.nothomealone.resources.location_phone_family_map_low_battery_icon
import com.nothomealone.resources.location_phone_family_map_moving
import com.nothomealone.resources.location_phone_family_map_moving_now
import com.nothomealone.resources.location_phone_family_map_place_and_moving
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PersonChip
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.RestingPanelLine
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** With more people than this, the open list can be narrowed to those moving or low on battery. */
private const val PEOPLE_WITHOUT_FILTERS = 5

/** Whom the open list shows. */
private enum class PeopleFilter { Everyone, Moving, LowBattery }

/**
 * The family over the map, in the dock's resting panel: folded, a line of people that scrolls sideways; open, everyone
 * with where they are, those not on the map last. [onOpen] opens one. While there is nobody to show it says why.
 */
@Composable
internal fun familyPanel(
    members: LoadState<MapMembers>,
    view: PanelView,
    onViewChange: (PanelView) -> Unit,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (memberId: String) -> Unit,
): RestingPanel {
    val loaded = (members as? LoadState.Content)?.data
    val title = stringResource(Res.string.location_phone_family_map_family)

    fun panel(
        folded: @Composable () -> Unit,
        open: @Composable () -> Unit,
        supporting: String? = null,
    ) = RestingPanel(title, view, onViewChange, supporting, folded = folded, open = { open() })
    return when {
        loaded == null -> {
            val failed = members is LoadState.Error
            val text =
                if (failed) {
                    stringResource(Res.string.location_map_load_failed)
                } else {
                    gettingStatus(Res.string.location_phone_family_map_getting).text
                }
            panel(
                folded = { RestingPanelLine(text, onClick = { onViewChange(PanelView.Open) }) },
                open = { if (failed) PanelText(text) else PartLoading() },
            )
        }

        loaded.isEmpty -> {
            val nobody = stringResource(Res.string.location_map_empty_title)
            panel(
                folded = { RestingPanelLine(nobody, onClick = { onViewChange(PanelView.Open) }) },
                open = { PanelText(stringResource(Res.string.location_map_empty_body)) },
                supporting = nobody,
            )
        }

        else -> {
            panel(
                folded = { PeopleLine(loaded, now, timeZone, onOpen) },
                open = { PeopleList(loaded, now, timeZone, onOpen) },
                supporting = onMapText(loaded),
            )
        }
    }
}

@Composable
private fun PeopleLine(
    members: MapMembers,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (memberId: String) -> Unit,
) {
    val lowBattery = stringResource(Res.string.location_phone_family_map_low_battery_icon)
    val moving = stringResource(Res.string.location_phone_family_map_moving_now)
    ChipRow(modifier = Modifier.padding(bottom = NhaSpacing.space1).testTag("location-people-line")) {
        (members.sharing + members.notOnMap).forEach { onMap ->
            PersonChip(
                name = onMap.member.displayName,
                detail = if (onMap.isMoving(now)) moving else whereaboutsText(onMap, now, timeZone),
                onClick = { onOpen(onMap.member.id) },
                avatar = { MemberAvatar(onMap.member, AvatarSize.Xs) },
                icon = Res.drawable.ic_battery_low.takeIf { onMap.lowOnBattery },
                iconLabel = lowBattery,
                modifier = Modifier.testTag("location-chip-${onMap.member.id}"),
            )
        }
    }
}

@Composable
private fun PeopleList(
    members: MapMembers,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (memberId: String) -> Unit,
) {
    val moving = members.moving
    val low = members.lowOnBattery
    val narrows = members.sharing.size + members.notOnMap.size > PEOPLE_WITHOUT_FILTERS && (moving.isNotEmpty() || low.isNotEmpty())
    var picked by rememberSaveable { mutableStateOf(PeopleFilter.Everyone) }
    // A filter whose chip is gone, as nobody is left in it, shows everyone again.
    val narrowed =
        when (picked) {
            PeopleFilter.Everyone -> null
            PeopleFilter.Moving -> moving
            PeopleFilter.LowBattery -> low
        }?.takeIf { narrows && it.isNotEmpty() }
    if (narrows) {
        ChipRow {
            ChoiceChip(
                text = stringResource(Res.string.location_phone_family_map_everyone),
                selected = narrowed == null,
                onSelectedChange = { picked = PeopleFilter.Everyone },
                onlyOne = true,
            )
            if (moving.isNotEmpty()) {
                ChoiceChip(
                    text = stringResource(Res.string.location_phone_family_map_moving, moving.size.toString()),
                    selected = narrowed != null && picked == PeopleFilter.Moving,
                    onSelectedChange = { picked = PeopleFilter.Moving },
                    onlyOne = true,
                )
            }
            if (low.isNotEmpty()) {
                ChoiceChip(
                    text = stringResource(Res.string.location_phone_family_map_low_battery, low.size.toString()),
                    selected = narrowed != null && picked == PeopleFilter.LowBattery,
                    onSelectedChange = { picked = PeopleFilter.LowBattery },
                    onlyOne = true,
                )
            }
        }
    }
    if (narrowed != null) {
        narrowed.forEach { PersonRow(it, now, timeZone, onOpen) }
        return
    }
    members.sharing.forEach { PersonRow(it, now, timeZone, onOpen) }
    if (members.notOnMap.isNotEmpty()) {
        PanelLabel(stringResource(Res.string.location_map_not_on_map))
        members.notOnMap.forEach { PersonRow(it, now, timeZone, onOpen) }
    }
}

/** A person with where they are, how old that is and their battery. */
@Composable
private fun PersonRow(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (memberId: String) -> Unit,
) {
    val latest = onMap.latest?.takeIf { onMap.onMap }
    val line = memberLine(onMap, now, timeZone).text
    val moving = onMap.isMoving(now)
    ScreenRow(
        title = onMap.member.displayName,
        supporting = if (moving) stringResource(Res.string.location_phone_family_map_place_and_moving, line) else line,
        // The word comes last, so a long place name would cut it off.
        wrap = moving,
        // The title already says the name.
        lead = { Box(modifier = Modifier.clearAndSetSemantics {}) { MemberAvatar(onMap.member, AvatarSize.Sm) } },
        trailing =
            latest?.let {
                {
                    Column(horizontalAlignment = Alignment.End) {
                        // "Last seen 5 h ago" already says it.
                        if (!isStale(it.recordedAt, now)) {
                            Text(
                                text = shortAgoText(it.recordedAt, now, timeZone),
                                style = NhaTheme.typography.bodySm,
                                color = NhaTheme.colors.mutedForeground,
                            )
                        }
                        it.batteryPercent?.let { percent -> BatteryLevel(percent) }
                    }
                }
            },
        onClick = { onOpen(onMap.member.id) },
        modifier = Modifier.testTag("location-member-${onMap.member.id}"),
    )
}

@Composable
private fun MemberAvatar(
    member: Member,
    size: AvatarSize,
) = Avatar(name = member.displayName, color = memberColor(member.colour), size = size, photoUrl = member.avatarUrl)
