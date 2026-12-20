package com.nothomealone.location.places

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationPlaceRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.location_places_add
import com.nothomealone.resources.location_places_alerts_on
import com.nothomealone.resources.location_places_empty_body
import com.nothomealone.resources.location_places_empty_title
import com.nothomealone.resources.location_places_list_label
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.resources.location_places_no_alerts
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Design 4.1: the Places tab, [LocationPlacesContent] wired to [viewModel]; a place opens its screen. */
@Composable
fun LocationPlacesTab(
    navigator: ShellNavigator,
    viewModel: PlacesViewModel = koinViewModel(key = "location-places"),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    LocationPlacesContent(
        uiState = uiState,
        actions =
            LocationPlacesActions(
                onRefresh = viewModel::refresh,
                onOpen = { navigator.push(LocationPlaceRoute(it)) },
                onAdd = { navigator.push(LocationNewPlaceRoute) },
            ),
    )
}

/** What the tab's controls do: [LocationPlacesTab] wires them; tests pass only those they follow. */
internal class LocationPlacesActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (placeId: String) -> Unit = {},
    val onAdd: () -> Unit = {},
)

/**
 * The family's places, each with its radius and how many of the member's alerts are on (design 4.1 on a phone),
 * "Add place" floating over them for a member with edit; with none yet, why to add one.
 */
@Composable
internal fun LocationPlacesContent(
    uiState: PlacesUiState,
    actions: LocationPlacesActions,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize()) {
        ScreenState(
            state = uiState.places,
            errorTitle = stringResource(Res.string.location_places_load_failed),
            onRetry = actions.onRefresh,
            skeleton = { PlacesSkeleton() },
            isEmpty = { it.isEmpty() },
            empty = { RefreshableLists(onRefresh = actions.onRefresh) { NoPlacesYet(uiState.canEdit, actions.onAdd) } },
            modifier = Modifier.fillMaxSize(),
        ) { places ->
            RefreshableLists(onRefresh = actions.onRefresh) { PlaceList(places, uiState.canEdit, actions.onOpen) }
        }
        val loaded = (uiState.places as? LoadState.Content)?.data
        if (uiState.canEdit && !loaded.isNullOrEmpty()) {
            AddPlaceButton(
                onAdd = actions.onAdd,
                modifier =
                    Modifier
                        .align(Alignment.BottomEnd)
                        .padding(NhaSpacing.space4)
                        .padding(WindowInsets.navigationBars.asPaddingValues()),
            )
        }
    }
}

@Composable
private fun PlaceList(
    places: List<PlaceRow>,
    canEdit: Boolean,
    onOpen: (placeId: String) -> Unit,
) {
    val label = stringResource(Res.string.location_places_list_label)
    LazyColumn(
        modifier =
            Modifier
                .fillMaxSize()
                .background(NhaTheme.colors.card)
                .semantics { contentDescription = label }
                .testTag("location-places"),
        // Room under the last place for "Add place" floating over the list.
        contentPadding = PaddingValues(bottom = if (canEdit) NhaSpacing.space24 else NhaSpacing.space2),
    ) {
        items(places, key = { it.place.id }) { row -> PlaceListRow(row, onOpen) }
    }
}

/** A place's row: its icon, its name, "150 m · 4 alerts on", and the chevron to its screen. */
@Composable
private fun PlaceListRow(
    row: PlaceRow,
    onOpen: (placeId: String) -> Unit,
) {
    val place = row.place
    val alerts =
        row.alertsOn?.let { count ->
            if (count == 0) {
                stringResource(Res.string.location_places_no_alerts)
            } else {
                pluralStringResource(Res.plurals.location_places_alerts_on, count, count)
            }
        }
    ListRow(
        title = place.name,
        supportingText = listOfNotNull(radiusText(place.radiusMeters), alerts).joinToString(LINE_SEPARATOR),
        leading = { PlaceIcon() },
        trailing = { ListRowChevron() },
        onClick = { onOpen(place.id) },
        modifier = Modifier.testTag("location-place-${place.id}"),
    )
}

/** The design's `.state-ic.info`: a place's pin in a 40 dp circle of the info tint. */
@Composable
internal fun PlaceIcon(modifier: Modifier = Modifier) {
    val colors = NhaTheme.colors
    Box(modifier = modifier.size(NhaSpacing.space10).background(colors.infoSubtle, CircleShape), contentAlignment = Alignment.Center) {
        Icon(icon = Res.drawable.ic_map_pin, contentDescription = null, size = NhaSpacing.space5, tint = colors.infoForeground)
    }
}

/** "Add place", floating at the end of the screen. */
@Composable
private fun AddPlaceButton(
    onAdd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        text = stringResource(Res.string.location_places_add),
        onClick = onAdd,
        leadingIcon = Res.drawable.ic_plus,
        modifier = modifier.testTag("location-add-place"),
    )
}

/** No places yet: what they are for, and "Add place" for a member with edit. */
@Composable
private fun NoPlacesYet(
    canEdit: Boolean,
    onAdd: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(top = NhaSpacing.space8)) {
        EmptyState(
            icon = Res.drawable.ic_map_pin,
            title = stringResource(Res.string.location_places_empty_title),
            text = stringResource(Res.string.location_places_empty_body),
            modifier = Modifier.fillMaxWidth().testTag("location-places-empty"),
            action = if (canEdit) ({ AddPlaceButton(onAdd) }) else null,
        )
    }
}

/** Rows with an icon and two lines, while the places first load (design 11.1). */
@Composable
private fun PlacesSkeleton() {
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
