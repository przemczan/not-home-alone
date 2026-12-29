package com.nothomealone.location.places

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationPlaceRoute
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.FamilyMapDockRow
import com.nothomealone.location.ui.rememberFamilyMapAreaState
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_dashed
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_move
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.location_map_failed_title
import com.nothomealone.resources.location_phone_places_around_it
import com.nothomealone.resources.location_phone_places_edit
import com.nothomealone.resources.location_phone_places_move_pin
import com.nothomealone.resources.location_phone_places_name
import com.nothomealone.resources.location_phone_places_pick_title
import com.nothomealone.resources.location_phone_places_save
import com.nothomealone.resources.location_phone_places_use_spot
import com.nothomealone.resources.location_places_connections_description
import com.nothomealone.resources.location_places_connections_moved
import com.nothomealone.resources.location_places_connections_resized
import com.nothomealone.resources.location_places_connections_save_failed
import com.nothomealone.resources.location_places_connections_switch
import com.nothomealone.resources.location_places_connections_ticking
import com.nothomealone.resources.location_places_connections_unticking
import com.nothomealone.resources.location_places_form_icon
import com.nothomealone.resources.location_places_form_name_required
import com.nothomealone.resources.location_places_form_new_title
import com.nothomealone.resources.location_places_form_save_failed
import com.nothomealone.resources.location_places_search_pick_on_map_hint
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StepRow
import com.nothomealone.ui.components.discardPanel
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.restingForm
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * New place, from [from], or Edit the place for [placeId]: [PlaceFormContent] wired to [viewModel]. A new place, once
 * saved, opens in the form's place, where Tell me when is the next thing the member sees; a changed one goes back.
 */
@Composable
fun PlaceFormScreen(
    placeId: String?,
    navigator: ShellNavigator,
    from: NewPlaceFrom = NewPlaceFrom(),
    startsTicked: Boolean = false,
    viewModel: PlaceFormViewModel =
        koinViewModel(key = "location-place-form-${placeId ?: "new"}") { parametersOf(placeId, from, startsTicked) },
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                is PlaceFormNotice.Saved -> {
                    if (placeId == null) {
                        navigator.replace(LocationPlaceRoute(notice.placeId, added = true, notTicked = notice.notTicked))
                    } else {
                        navigator.back()
                    }
                }

                PlaceFormNotice.TickFailed -> {
                    launch { snackbar.show(getString(Res.string.location_places_connections_save_failed)) }
                }

                is PlaceFormNotice.Failed -> {
                    launch { snackbar.show(getString(Res.string.location_places_form_save_failed)) }
                }
            }
        }
    }
    PlaceFormContent(
        uiState = uiState,
        name = viewModel.name,
        map = map,
        renderers = renderers,
        startsPicking = placeId == null && from.point == null,
        snackbar = snackbar,
        actions =
            PlaceFormActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                // The list is often right behind, so it never opens over itself.
                onOpenPlaces = { if (!navigator.backTo(LocationPlacesRoute)) navigator.replace(LocationPlacesRoute) },
                onIconChange = viewModel::onIconChange,
                onRadiusStep = viewModel::onRadiusStep,
                onTickChange = viewModel::onTickChange,
                onSpotPicked = viewModel::onSpotPicked,
                onSave = viewModel::save,
            ),
    )
}

/** What the form's controls do: [PlaceFormScreen] wires them; tests pass only those they follow. */
internal class PlaceFormActions(
    /** Leaves the form, once nothing would be lost or the member said it may go. */
    val onBack: () -> Unit = {},
    /** "Try again" on an edited place that didn't load. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    /** The way on from an edited place that is gone. */
    val onOpenPlaces: () -> Unit = {},
    val onIconChange: (PlaceIcon) -> Unit = {},
    val onRadiusStep: (larger: Boolean) -> Unit = {},
    val onTickChange: (ticked: Boolean) -> Unit = {},
    val onSpotPicked: (LatLng) -> Unit = {},
    val onSave: () -> Unit = {},
)

/**
 * The form over a map that shows the place's circle: its name, its icon and how large it is around, and Move the pin.
 * That, and a new place that [startsPicking], shows the map alone, moving under a pin in its middle until the member
 * uses the spot. Leaving with unsaved changes asks first. An edited place shows once it is loaded, or why it can't be.
 */
@Composable
internal fun PlaceFormContent(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: PlaceFormActions,
    startsPicking: Boolean = false,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    if (!uiState.ready) {
        PlaceUnavailable(uiState.place, actions.onBack, actions.onRefresh, actions.onOpenPlaces)
        return
    }
    var picking by rememberSaveable { mutableStateOf(startsPicking) }
    var asking by rememberSaveable { mutableStateOf(false) }
    // Where the camera is while the pin stands over it; the last time's is no answer to this one.
    var camera by remember(picking) { mutableStateOf<MapCamera?>(null) }
    val area = rememberFamilyMapAreaState()
    val scope = rememberCoroutineScope()
    val leaveForm = { if (uiState.hasChanges(name.text)) asking = true else actions.onBack() }
    // A new place whose spot was never picked has no form to return to.
    val leavePin = { if (uiState.centre == null) actions.onBack() else picking = false }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = picking,
        onBackCompleted = leavePin,
    )
    ScreenLayout(
        title =
            stringResource(
                when {
                    picking -> Res.string.location_phone_places_pick_title
                    uiState.editing -> Res.string.location_phone_places_edit
                    else -> Res.string.location_places_form_new_title
                },
            ),
        status =
            ScreenStatus(
                if (picking) {
                    stringResource(Res.string.location_places_search_pick_on_map_hint)
                } else {
                    uiState.address ?: aroundText(uiState.radiusMeters)
                },
            ),
        onBack = if (picking) leavePin else leaveForm,
        fullScreen = true,
        dock = { dock ->
            Dock(
                state = dock,
                panel = if (asking) discardPanel(onDiscard = actions.onBack, onClose = { asking = false }) else null,
                resting =
                    if (picking) {
                        null
                    } else {
                        formPanel(
                            uiState = uiState,
                            name = name,
                            actions = actions,
                            onClose = leaveForm,
                            onMovePin = { picking = true },
                            onRetryMap =
                                if (area.failed(map)) {
                                    {
                                        area.retry()
                                        scope.launch { actions.onRetryMap() }
                                    }
                                } else {
                                    null
                                },
                        )
                    },
                snackbar = snackbar,
            ) {
                when {
                    !picking -> {
                        DockButtonRow(
                            text = stringResource(Res.string.location_phone_places_save),
                            onClick = actions.onSave,
                            enabled = uiState.canSave(name.text),
                            busy = uiState.saving,
                        )
                    }

                    area.failed(map) -> {
                        FamilyMapDockRow(map, area, uiState.canSetUpMap, actions.onRetryMap, onOptions = null)
                    }

                    else -> {
                        DockButtonRow(
                            text = stringResource(Res.string.location_phone_places_use_spot),
                            icon = Res.drawable.ic_check,
                            onClick = {
                                camera?.let { actions.onSpotPicked(it.centre) }
                                picking = false
                            },
                            enabled = camera != null,
                        )
                    }
                }
            }
        },
    ) { padding ->
        FamilyMapArea(map, uiState.canSetUpMap, renderers, state = area, messagePadding = padding) { spec, onLoadFailed ->
            FormMap(
                spec = spec,
                uiState = uiState,
                name = name,
                picking = picking,
                camera = camera,
                onCameraMove = { camera = it },
                renderers = renderers,
                covered = padding,
                onLoadFailed = onLoadFailed,
            )
        }
    }
}

/**
 * The place's circle where it stands, whole at every size; while [picking], the map moves under a fixed pin instead, the
 * circle drawn over it at the [camera]'s scale so it stays with the pin.
 */
@Composable
private fun FormMap(
    spec: FamilyMapSpec,
    uiState: PlaceFormUiState,
    name: TextFieldState,
    picking: Boolean,
    camera: MapCamera?,
    onCameraMove: (MapCamera) -> Unit,
    renderers: FamilyMapRenderers,
    covered: PaddingValues,
    onLoadFailed: () -> Unit,
) {
    val centre = uiState.centre
    val start = uiState.start
    Box(modifier = Modifier.fillMaxSize()) {
        FamilyMap(
            spec = spec,
            markers = emptyList(),
            places =
                if (picking || centre == null) {
                    emptyList()
                } else {
                    listOf(ringOf(centre, uiState.radiusMeters, "${name.text}".trim(), uiState.icon))
                },
            focus =
                when {
                    // Keyed once, so the camera frames the start and never again: the member moves the map from there.
                    picking && start != null -> MapFocus.Area(start, uiState.radiusMeters.toDouble(), key = PIN_FOCUS)

                    !picking && centre != null -> ringFocus(centre, uiState.radiusMeters)

                    else -> MapFocus.Everything()
                },
            onCameraMove = onCameraMove.takeIf { picking },
            contentPadding = covered,
            onLoadFailed = onLoadFailed,
            renderers = renderers,
            modifier = Modifier.fillMaxSize().testTag("location-place-form-map"),
        )
        // In the middle of the part the header and the dock leave free, where the camera's centre is.
        if (picking) {
            PinOverMap(
                radius = camera?.let { (uiState.radiusMeters / it.metresPerDp).toFloat() },
                modifier = Modifier.fillMaxSize().padding(covered),
            )
        }
    }
}

/** The form's fields. While the map couldn't load, [onRetryMap] stands where Move the pin would. */
@Composable
private fun formPanel(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    actions: PlaceFormActions,
    onClose: () -> Unit,
    onMovePin: () -> Unit,
    onRetryMap: (() -> Unit)?,
): RestingPanel {
    val title = stringResource(if (uiState.editing) Res.string.location_phone_places_edit else Res.string.location_places_form_new_title)
    val radius = uiState.radiusMeters
    return restingForm(title = title, onClose = onClose) {
        PanelNameField(
            state = name,
            placeholder = stringResource(Res.string.location_phone_places_name),
            maxLength = PlaceLimits.NAME_MAX_LENGTH,
            focusOnOpen = !uiState.editing && name.text.isEmpty(),
            onDone = actions.onSave,
            modifier = Modifier.testTag("location-place-form-name"),
        )
        if (uiState.checked && name.text.isBlank()) {
            PanelError(stringResource(Res.string.location_places_form_name_required))
        }
        uiState.tick?.let { ConnectionsSwitch(it, uiState.tickNews, actions.onTickChange) }
        PanelLabel(stringResource(Res.string.location_places_form_icon))
        IconChips(uiState, actions.onIconChange)
        StepRow(
            label = stringResource(Res.string.location_phone_places_around_it),
            icon = Res.drawable.ic_circle_dashed,
            value = radiusText(radius),
            onLess = { actions.onRadiusStep(false) }.takeIf { radius > PlaceLimits.RADIUS_MIN },
            onMore = { actions.onRadiusStep(true) }.takeIf { radius < PlaceLimits.RADIUS_MAX },
            modifier = Modifier.testTag("location-place-form-radius"),
        )
        if (onRetryMap != null) {
            OptionRow(
                text = stringResource(Res.string.mobile_states_try_again),
                supporting = stringResource(Res.string.location_map_failed_title),
                icon = Res.drawable.ic_refresh_cw,
                onClick = onRetryMap,
            )
        } else {
            OptionRow(
                text = stringResource(Res.string.location_phone_places_move_pin),
                icon = Res.drawable.ic_move,
                onClick = onMovePin,
            )
        }
    }
}

/** "Connections may know about this place", which goes with Save, and what saving it tells the members who let them know. */
@Composable
private fun ConnectionsSwitch(
    tick: ConnectionsTick,
    news: TickNews?,
    onChange: (ticked: Boolean) -> Unit,
) {
    OptionSwitchRow(
        text = stringResource(Res.string.location_places_connections_switch),
        icon = Res.drawable.ic_plug,
        checked = tick.ticked,
        onCheckedChange = onChange,
        supporting = stringResource(Res.string.location_places_connections_description),
        modifier = Modifier.testTag("location-place-form-connections"),
    )
    if (news != null) {
        NoteRow(
            text =
                stringResource(
                    when (news) {
                        TickNews.Ticked -> Res.string.location_places_connections_ticking
                        TickNews.Unticked -> Res.string.location_places_connections_unticking
                        TickNews.Moved -> Res.string.location_places_connections_moved
                        TickNews.Resized -> Res.string.location_places_connections_resized
                    },
                ),
            icon = Res.drawable.ic_info,
        )
    }
}

/** The eight icons in one line, the one the form started with first, so the picked one is in sight as it opens. */
@Composable
private fun IconChips(
    uiState: PlaceFormUiState,
    onPick: (PlaceIcon) -> Unit,
) {
    val first = uiState.original?.icon
    ChipRow {
        PlaceIcon.entries.sortedByDescending { it == first }.forEach { icon ->
            ChoiceChip(
                text = stringResource(icon.label),
                selected = icon == uiState.icon,
                onSelectedChange = { onPick(icon) },
                onlyOne = true,
                icon = icon.drawable,
                modifier = Modifier.testTag("location-place-form-icon-${icon.name.lowercase()}"),
            )
        }
    }
}

private const val PIN_FOCUS = "place-pin"
