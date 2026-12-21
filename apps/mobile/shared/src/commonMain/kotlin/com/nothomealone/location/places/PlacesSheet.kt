package com.nothomealone.location.places

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_plus
import com.nothomealone.resources.location_places_add
import com.nothomealone.resources.location_places_empty_body
import com.nothomealone.resources.location_places_empty_title
import com.nothomealone.resources.location_places_list_label
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.shell.memberColor
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** B.4: the family's places in the map's sheet, each with who is there now, and Add place at the end. */
@Composable
fun PlacesSheetList(
    onPlaceChosen: (placeId: String) -> Unit,
    onAddPlace: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val viewModel: PlacesViewModel = koinViewModel(key = "location-places")
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    PlacesSheetListContent(
        uiState = uiState,
        actions = LocationPlacesActions(onRefresh = viewModel::refresh, onOpen = onPlaceChosen, onAdd = onAddPlace),
        modifier = modifier,
    )
}

/** What the list's controls do: [PlacesSheetList] wires them; tests pass only those they follow. */
internal class LocationPlacesActions(
    /** "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (placeId: String) -> Unit = {},
    val onAdd: () -> Unit = {},
)

/**
 * The sheet's list as drawn (B.4 left): a row per place with its tile, its name and who is there now, their avatars
 * and the chevron, then "Add place" as an outline button for a member with edit; while loading a few rows, on failure
 * why with Try again, and with no places yet what they're for.
 */
@Composable
internal fun PlacesSheetListContent(
    uiState: PlacesUiState,
    actions: LocationPlacesActions,
    modifier: Modifier = Modifier,
) {
    ScreenState(
        state = uiState.places,
        errorTitle = stringResource(Res.string.location_places_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { PlacesSkeleton() },
        isEmpty = { it.isEmpty() },
        empty = { NoPlacesYet(uiState.canEdit, actions.onAdd) },
        modifier = modifier,
    ) { places ->
        val label = stringResource(Res.string.location_places_list_label)
        LazyColumn(modifier = Modifier.fillMaxWidth().semantics { contentDescription = label }.testTag("location-places")) {
            items(places, key = { it.place.id }) { row -> PlaceSheetRow(row, actions.onOpen) }
            if (uiState.canEdit) {
                item(key = "add") {
                    AddPlaceButton(
                        onAdd = actions.onAdd,
                        modifier =
                            Modifier.fillMaxWidth().padding(
                                start = NhaSpacing.space4,
                                end = NhaSpacing.space4,
                                top = NhaSpacing.space2,
                                bottom = NhaSpacing.space4,
                            ),
                    )
                }
            }
        }
    }
}

/** A place's row: its tile, its name, "Ola is here now" or "Nobody's here", the avatars of who's there, and the chevron. */
@Composable
internal fun PlaceSheetRow(
    row: PlaceRow,
    onOpen: (placeId: String) -> Unit,
) {
    val place = row.place
    ListRow(
        title = place.name,
        supporting = { HereNowText(row.hereNow) },
        leading = { PlaceTile(place.icon.drawable) },
        trailing = {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                if (row.hereNow.isNotEmpty()) {
                    AvatarStack(members = row.hereNow.map { AvatarStackMember(it.displayName, memberColor(it.colour), it.avatarUrl) })
                }
                ListRowChevron()
            }
        },
        onClick = { onOpen(place.id) },
        modifier = Modifier.testTag("location-place-${place.id}"),
    )
}

/** "Add place", an outline button with the pin and plus: Check in already holds the floating spot. */
@Composable
internal fun AddPlaceButton(
    onAdd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        text = stringResource(Res.string.location_places_add),
        onClick = onAdd,
        variant = ButtonVariant.Secondary,
        leadingIcon = Res.drawable.ic_map_pin_plus,
        modifier = modifier.testTag("location-add-place"),
    )
}

/** No places yet: what they are for, and "Add place" for a member with edit. */
@Composable
internal fun NoPlacesYet(
    canEdit: Boolean,
    onAdd: () -> Unit,
) {
    EmptyState(
        icon = Res.drawable.ic_map_pin,
        title = stringResource(Res.string.location_places_empty_title),
        text = stringResource(Res.string.location_places_empty_body),
        modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space4).testTag("location-places-empty"),
        action = if (canEdit) ({ AddPlaceButton(onAdd) }) else null,
    )
}

/** Rows with a tile and two lines, while the places first load. */
@Composable
internal fun PlacesSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth()) {
            repeat(SKELETON_ROWS) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SkeletonCircle(size = NhaSpacing.space10)
                    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space3Point5))
                        Skeleton(modifier = Modifier.fillMaxWidth(LINE_WIDTH).height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 3
private const val NAME_WIDTH = 0.5f
private const val LINE_WIDTH = 0.4f
