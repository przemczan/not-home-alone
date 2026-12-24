package com.nothomealone.location.places

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_locate_fixed
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.location_places_search_already_added
import com.nothomealone.resources.location_places_search_failed
import com.nothomealone.resources.location_places_search_kinds_area
import com.nothomealone.resources.location_places_search_kinds_nursery_school
import com.nothomealone.resources.location_places_search_kinds_place
import com.nothomealone.resources.location_places_search_kinds_school
import com.nothomealone.resources.location_places_search_kinds_shop
import com.nothomealone.resources.location_places_search_kinds_sport
import com.nothomealone.resources.location_places_search_kinds_street
import com.nothomealone.resources.location_places_search_kinds_swimming_pool
import com.nothomealone.resources.location_places_search_nothing_body
import com.nothomealone.resources.location_places_search_nothing_on_map
import com.nothomealone.resources.location_places_search_nothing_with
import com.nothomealone.resources.location_places_search_pick_on_map
import com.nothomealone.resources.location_places_search_source_hosted
import com.nothomealone.resources.location_places_search_source_map_file
import com.nothomealone.resources.location_places_search_title
import com.nothomealone.resources.location_places_search_where_iam
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The search for a place to add, over the dock's field while the member types: the family's own places of that name,
 * which [onOpen] opens, then what the map knows, nearest first, or why there is nothing. "Where I am now" and "Pick it
 * on the map" always end it, so a place can be added whatever the search finds.
 */
@Composable
internal fun addPlacePanel(
    uiState: AddPlaceUiState,
    actions: AddPlaceActions,
    onOpen: (placeId: String) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(
        key = "add-place",
        title = stringResource(Res.string.location_places_search_title),
        onClose = onClose,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        uiState.family.forEach { found -> FamilyPlaceRow(found, onOpen = { dock.closeThen { onOpen(it) } }) }
        Results(uiState, actions)
        // Without a position the member shared, such as with sharing off, there is no "where I am" to use.
        if (uiState.canUseWhereIAm) {
            OptionRow(
                text = stringResource(Res.string.location_places_search_where_iam),
                supporting = placeNameText(uiState.yourPlaceName),
                icon = Res.drawable.ic_locate_fixed,
                onClick = closeThen(actions.onUseWhereIAm),
            )
        }
        OptionRow(
            text = stringResource(Res.string.location_places_search_pick_on_map),
            icon = Res.drawable.ic_map_pin,
            onClick = closeThen(actions.onPickOnMap),
        )
        uiState.source?.takeIf { uiState.results is AddressResults.Shown }?.let { SourceHint(it) }
    }

@Composable
private fun ColumnScope.Results(
    uiState: AddPlaceUiState,
    actions: AddPlaceActions,
) {
    val dock = LocalDockState.current
    when (val results = uiState.results) {
        AddressResults.NotYet, AddressResults.NowhereToSearch -> {
            Unit
        }

        AddressResults.Waiting -> {
            LoadingRows(rows = WAITING_ROWS)
        }

        AddressResults.Failed -> {
            PanelTitle(stringResource(Res.string.location_places_search_failed))
            OptionRow(
                text = stringResource(Res.string.mobile_states_try_again),
                icon = Res.drawable.ic_refresh_cw,
                onClick = actions.onRetry,
            )
        }

        is AddressResults.Shown -> {
            if (uiState.nothingFound) {
                PanelTitle(
                    title =
                        providerName(results.source)?.let { stringResource(Res.string.location_places_search_nothing_with, it) }
                            ?: stringResource(Res.string.location_places_search_nothing_on_map),
                    supporting = stringResource(Res.string.location_places_search_nothing_body),
                )
            }
            results.results.forEach { FoundAddressRow(it, onPick = { picked -> dock.closeThen { actions.onResult(picked) } }) }
        }
    }
}

/** One of the family's places: it is there already, so it opens instead of being added again. */
@Composable
private fun FamilyPlaceRow(
    found: FamilyPlaceResult,
    onOpen: (placeId: String) -> Unit,
) {
    val place = found.place
    ScreenRow(
        title = place.name,
        supporting = stringResource(Res.string.location_places_search_already_added),
        lead = { LeadTile(place.icon.drawable) },
        trailing = { if (found.hereNow.isNotEmpty()) HereNowAvatars(found.hereNow) },
        onClick = { onOpen(place.id) },
        modifier = Modifier.testTag("location-add-place-family-${place.id}"),
    )
}

/** What the map knows: its name, its kind and area, and how far it is. */
@Composable
private fun FoundAddressRow(
    found: FoundAddress,
    onPick: (AddressResult) -> Unit,
) {
    val result = found.result
    ScreenRow(
        title = result.name,
        supporting = resultLine(result),
        value = found.distanceMetres?.let { distanceText(it) },
        lead = { LeadTile(result.kind.drawable) },
        onClick = { onPick(result) },
        modifier = Modifier.testTag("location-add-place-result"),
    )
}

/** "Street · Śródmieście", "School · Mokotów"; an address only its area. */
@Composable
private fun resultLine(result: AddressResult): String? {
    val kind = result.kind.label?.let { stringResource(it) }
    return listOfNotNull(kind, result.area).joinToString(LINE_SEPARATOR).takeIf { it.isNotEmpty() }
}

/** What a result's line calls its kind; null for an address, which its area says enough of. */
private val AddressKind.label: StringResource?
    get() =
        when (this) {
            AddressKind.Address -> null
            AddressKind.Street -> Res.string.location_places_search_kinds_street
            AddressKind.Area -> Res.string.location_places_search_kinds_area
            AddressKind.School -> Res.string.location_places_search_kinds_school
            AddressKind.NurserySchool -> Res.string.location_places_search_kinds_nursery_school
            AddressKind.Sport -> Res.string.location_places_search_kinds_sport
            AddressKind.SwimmingPool -> Res.string.location_places_search_kinds_swimming_pool
            AddressKind.Shop -> Res.string.location_places_search_kinds_shop
            AddressKind.Place -> Res.string.location_places_search_kinds_place
        }

/** Where the search ran, and where what's typed goes. */
@Composable
private fun SourceHint(source: AddressSearchSource) =
    PanelHint(text = searchSourceText(source), modifier = Modifier.testTag("location-add-place-source"))

/** Where an address search runs on [source], and whether what is typed leaves the family's server for it. */
@Composable
internal fun searchSourceText(source: AddressSearchSource): String {
    val provider = providerName(source) ?: return stringResource(Res.string.location_places_search_source_map_file)
    return stringResource(Res.string.location_places_search_source_hosted, provider)
}

/** A hosted provider's own name, which isn't translated; null for the family's map file. */
private fun providerName(source: AddressSearchSource): String? =
    when (source) {
        AddressSearchSource.MapFile -> null
        AddressSearchSource.MapTiler -> "MapTiler"
        AddressSearchSource.Stadia -> "Stadia Maps"
    }

private const val WAITING_ROWS = 2
