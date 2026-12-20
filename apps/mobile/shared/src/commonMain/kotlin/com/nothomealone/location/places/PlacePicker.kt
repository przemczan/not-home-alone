package com.nothomealone.location.places

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.Place
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.location_place_picker_empty
import com.nothomealone.resources.location_place_picker_load_failed
import com.nothomealone.resources.location_place_picker_loading
import com.nothomealone.resources.location_place_picker_none
import com.nothomealone.resources.location_place_picker_retry
import com.nothomealone.resources.location_place_picker_unlisted
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * The family's places as another module's form picks one, such as a Calendar event's place
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md), as the web's
 * LocationPlacePicker. Seeing them needs view, as the places list does.
 */
object LocationPlacePicker : PlacePickerSlot {
    override val needs: ModulePermission = ModulePermission.View

    @Composable
    override fun Picker(
        label: String,
        value: StoredLink?,
        onChange: (StoredLink?) -> Unit,
        modifier: Modifier,
        error: String?,
    ) {
        val repository: LocationRepository = koinInject()
        val places by repository.places.collectAsStateWithLifecycle(LoadState.Loading)
        PlacePickerField(
            label = label,
            places = places,
            value = value,
            onChange = onChange,
            onRetry = repository::refreshPlaces,
            modifier = modifier,
            error = error,
        )
    }
}

/** What the picker's field shows, from the places as loaded and the place picked now. */
internal sealed interface PlacePickerState {
    /** The places load: nothing to pick yet. */
    data object Loading : PlacePickerState

    /** They couldn't load: "Try again" beside. */
    data object LoadFailed : PlacePickerState

    /** The family has no places, and none is picked: nothing to pick. */
    data object Empty : PlacePickerState

    /** The places to pick from, the one picked by its id, and whether that one is no longer listed. */
    data class Choosing(
        val places: List<Place>,
        val pickedId: String?,
        val unlisted: Boolean,
    ) : PlacePickerState
}

/** The picker's state for [places] with [value] picked: a place picked that is no longer listed stays picked. */
internal fun placePickerState(
    places: LoadState<List<Place>>,
    value: StoredLink?,
): PlacePickerState {
    val listed =
        when (places) {
            LoadState.Loading -> return PlacePickerState.Loading
            is LoadState.Error -> return PlacePickerState.LoadFailed
            is LoadState.Content -> places.data
        }
    val pickedId = value?.itemId
    if (listed.isEmpty() && pickedId == null) return PlacePickerState.Empty
    return PlacePickerState.Choosing(listed, pickedId, unlisted = pickedId != null && listed.none { it.id == pickedId })
}

/** A place [placeId] as the link a form keeps. */
internal fun placeLinkOf(placeId: String?): StoredLink? = placeId?.let { StoredLink(ModuleKeys.LOCATION, it) }

/**
 * The picker as a field with [label]: the place picked, None, or "A place no longer listed", which opens a sheet of
 * None and the places by name. While the places load, fail to or are none, the field says so and can't be opened.
 */
@Composable
internal fun PlacePickerField(
    label: String,
    places: LoadState<List<Place>>,
    value: StoredLink?,
    onChange: (StoredLink?) -> Unit,
    onRetry: suspend () -> Unit,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    when (val state = placePickerState(places, value)) {
        PlacePickerState.Loading -> {
            ClosedField(label, stringResource(Res.string.location_place_picker_loading), error, modifier)
        }

        PlacePickerState.LoadFailed -> {
            val scope = rememberCoroutineScope()
            var retrying by remember { mutableStateOf(false) }
            Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                ClosedField(label, stringResource(Res.string.location_place_picker_load_failed), error)
                Button(
                    text = stringResource(Res.string.location_place_picker_retry),
                    onClick = {
                        retrying = true
                        scope.launch {
                            try {
                                onRetry()
                            } finally {
                                retrying = false
                            }
                        }
                    },
                    variant = ButtonVariant.Secondary,
                    loading = retrying,
                    modifier = Modifier.testTag("place-picker-retry"),
                )
            }
        }

        PlacePickerState.Empty -> {
            ClosedField(label, stringResource(Res.string.location_place_picker_empty), error, modifier)
        }

        is PlacePickerState.Choosing -> {
            ChoosingField(label, state, onChange, error, modifier)
        }
    }
}

/** The field with [text] in it, which can't be opened. */
@Composable
private fun ClosedField(
    label: String,
    text: String,
    error: String?,
    modifier: Modifier = Modifier,
) {
    PickerField(
        label = label,
        value = text,
        icon = Res.drawable.ic_map_pin,
        onClick = {},
        enabled = false,
        error = error,
        modifier = modifier.testTag("place-picker"),
    )
}

@Composable
private fun ChoosingField(
    label: String,
    state: PlacePickerState.Choosing,
    onChange: (StoredLink?) -> Unit,
    error: String?,
    modifier: Modifier,
) {
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState()
    val none = stringResource(Res.string.location_place_picker_none)
    val unlisted = stringResource(Res.string.location_place_picker_unlisted)
    val shown =
        when {
            state.pickedId == null -> none
            state.unlisted -> unlisted
            else -> state.places.first { it.id == state.pickedId }.name
        }
    PickerField(
        label = label,
        value = shown,
        icon = Res.drawable.ic_map_pin,
        onClick = { scope.launch { sheet.show() } },
        error = error,
        modifier = modifier.testTag("place-picker"),
    )
    BottomSheet(state = sheet, onDismiss = {}, title = label) {
        ChoiceList(
            choices =
                buildList {
                    add(Choice(value = NONE, title = none))
                    if (state.unlisted && state.pickedId != null) add(Choice(value = state.pickedId, title = unlisted))
                    state.places.forEach { add(Choice(value = it.id, title = it.name)) }
                },
            selected = state.pickedId ?: NONE,
            onChoose = { chosen ->
                if (chosen != (state.pickedId ?: NONE)) onChange(placeLinkOf(chosen.takeUnless { it == NONE }))
                scope.launch { sheet.hide() }
            },
            modifier = Modifier.testTag("place-picker-choices"),
        )
    }
}

/** The choice of no place; a place's id is never empty. */
private const val NONE = ""
