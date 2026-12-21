package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.location.data.PlaceName
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_map_load_failed
import com.nothomealone.resources.location_map_sheet_label
import com.nothomealone.resources.location_map_sheet_people
import com.nothomealone.resources.location_map_sheet_places
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What the map's sheet lists under its switch (B.1 and B.4). */
internal enum class SheetList { People, Places }

/**
 * The sheet's content: the person's card or the place's card open, each closed by system Back as by its X; otherwise
 * the People | Places switch over the people, as chips at the [lowest] stop and the Family list above it, or over the
 * places.
 */
@Composable
internal fun ColumnScope.MapSheet(
    uiState: LocationMapUiState,
    list: SheetList,
    onList: (SheetList) -> Unit,
    lowest: Boolean,
    now: Instant,
    timeZone: TimeZone,
    actions: LocationMapActions,
    slots: LocationMapSlots,
    onShareMyLocation: () -> Unit,
) {
    val selected = uiState.selected
    val placeId = uiState.openPlaceId
    when {
        selected != null -> {
            CloseOnBack { actions.onSelect(null) }
            val at = (selected.latest?.placeName as? PlaceName.AtPlace)?.let { uiState.place(it.placeId) }
            MemberCard(
                onMap = selected,
                now = now,
                timeZone = timeZone,
                onClose = { actions.onSelect(null) },
                onOpenHistory = actions.onOpenHistory,
                place = at,
                alert = at?.let { place -> uiState.alerts.find { it.placeId == place.id && it.memberId == selected.member.id } },
                onOpenAlerts = actions.onOpenPlace,
                locate = uiState.locates[selected.member.id],
                onLocate = actions.onLocate,
                compact = lowest,
                modifier = Modifier.weight(1f),
            )
        }

        placeId != null -> {
            CloseOnBack { actions.onOpenPlace(null) }
            // The card is as tall as its content, so the sheet scrolls it.
            Column(modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                slots.placeCard(placeId, Modifier.fillMaxWidth())
            }
        }

        else -> {
            ListSwitch(list, onList)
            when (list) {
                SheetList.People -> People(uiState, lowest, now, timeZone, actions, onShareMyLocation, Modifier.weight(1f).fillMaxWidth())
                SheetList.Places -> slots.places(Modifier.weight(1f).fillMaxWidth())
            }
        }
    }
}

/** System back closes the card open, back to the list, as its X does. */
@Composable
private fun CloseOnBack(onClose: () -> Unit) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = onClose,
    )
}

/** The design's `.sh-seg`: the small full-width People | Places switch heading the sheet. */
@Composable
private fun ListSwitch(
    list: SheetList,
    onList: (SheetList) -> Unit,
) {
    val labels =
        mapOf(
            SheetList.People to stringResource(Res.string.location_map_sheet_people),
            SheetList.Places to stringResource(Res.string.location_map_sheet_places),
        )
    val label = stringResource(Res.string.location_map_sheet_label)
    SegmentedControl(
        options = SheetList.entries,
        selected = list,
        onSelectedChange = onList,
        optionLabel = { labels.getValue(it) },
        modifier =
            Modifier
                .padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space0Point5,
                    bottom = NhaSpacing.space2Point5,
                ).semantics { contentDescription = label }
                .testTag("location-sheet-switch"),
    )
}

/** The people in each state of their list: chips at the [lowest] stop, the Family list above it. */
@Composable
private fun People(
    uiState: LocationMapUiState,
    lowest: Boolean,
    now: Instant,
    timeZone: TimeZone,
    actions: LocationMapActions,
    onShareMyLocation: () -> Unit,
    modifier: Modifier,
) {
    ScreenState(
        state = uiState.members,
        errorTitle = stringResource(Res.string.location_map_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { MembersSkeleton() },
        isEmpty = { it.isEmpty },
        empty = { RefreshableLists(onRefresh = actions.onRefresh) { NobodySharesYet(onShareMyLocation) } },
        timeZone = timeZone,
        modifier = modifier,
    ) { loaded ->
        if (lowest) {
            MemberChips(members = loaded, now = now, timeZone = timeZone, onSelect = actions.onSelect)
        } else {
            RefreshableLists(onRefresh = actions.onRefresh) {
                MemberList(members = loaded, places = uiState.places, now = now, timeZone = timeZone, onSelect = actions.onSelect)
            }
        }
    }
}

/** Rows with an avatar and two lines, while the list first loads (design 11.1). */
@Composable
private fun MembersSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth()) {
            repeat(SKELETON_ROWS) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SkeletonCircle(size = NhaSpacing.space10)
                    Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space3Point5))
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 3
private const val NAME_WIDTH = 0.6f
