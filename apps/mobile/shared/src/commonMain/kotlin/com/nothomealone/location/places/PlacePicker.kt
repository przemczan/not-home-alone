package com.nothomealone.location.places

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.text.intl.Locale
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.links.StoredLink
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.Place
import com.nothomealone.location.ui.mapLanguageOf
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.FoundPlace
import com.nothomealone.modules.FoundPlaces
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.modules.covers
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_places_getting
import com.nothomealone.resources.location_place_picker_empty
import com.nothomealone.resources.location_place_picker_family
import com.nothomealone.resources.location_place_picker_load_failed
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.ui.components.loadIsSlow
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * The family's places as another module's form picks one, such as a Calendar event's place
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md), as the web's
 * LocationPlacePicker. Seeing them needs view, as the places list does.
 */
object LocationPlacePicker : PlacePickerSlot {
    override val needs: ModulePermission = ModulePermission.View

    /** The map is searched only for a member with edit, as the server has it; one with view finds the family's places. */
    @Composable
    override fun found(query: String): FoundPlaces {
        val repository: LocationRepository = koinInject()
        val modules: EnabledModules = koinInject()
        val search: AddPlaceViewModel = koinViewModel(viewModelStoreOwner = rememberOwnViewModelStoreOwner(this))
        val places by repository.places.collectAsStateWithLifecycle(LoadState.Loading)
        val permission by remember(modules) { modules.permissionOf(ModuleKeys.LOCATION) }.collectAsStateWithLifecycle(null)
        val searched by search.uiState.collectAsStateWithLifecycle()
        val language = mapLanguageOf(LocalAppLanguage.current ?: Locale.current.language)
        val onMap = if (permission?.covers(ModulePermission.Edit) == true) query else ""
        LaunchedEffect(search, onMap, language) { search.onQueryChange(onMap, language) }
        return foundPlaces(places, (searched.results as? AddressResults.Shown), query, repository::refreshPlaces)
    }
}

/** The family's [places] whose names hold [query], then what the search [onMap] found, whose results are only names. */
@Composable
internal fun foundPlaces(
    places: LoadState<List<Place>>,
    onMap: AddressResults.Shown?,
    query: String,
    onRetry: suspend () -> Unit,
): FoundPlaces {
    val listed = (places as? LoadState.Content)?.data.orEmpty()
    val family = stringResource(Res.string.location_place_picker_family)
    val ours =
        listed.filter { matchesSearch(it.name, query) }.map { FoundPlace(it.name, family, it.icon.drawable, placeLinkOf(it.id)) }
    val others =
        onMap?.results.orEmpty().map { (result) ->
            FoundPlace(
                name = result.name,
                supporting = result.area,
                icon = result.kind.drawable,
                link = null,
                text = listOfNotNull(result.name, result.area).joinToString(", "),
            )
        }
    return FoundPlaces(
        places = ours + others,
        note =
            when {
                places is LoadState.Loading -> if (loadIsSlow()) stringResource(Res.string.location_phone_places_getting) else null
                places is LoadState.Error -> stringResource(Res.string.location_place_picker_load_failed)
                onMap != null -> searchSourceText(onMap.source)
                listed.isEmpty() && query.isBlank() -> stringResource(Res.string.location_place_picker_empty)
                else -> null
            },
        onRetry = onRetry.takeIf { places is LoadState.Error },
    )
}

/** A place [placeId] as the link a form keeps. */
internal fun placeLinkOf(placeId: String?): StoredLink? = placeId?.let { StoredLink(ModuleKeys.LOCATION, it) }
