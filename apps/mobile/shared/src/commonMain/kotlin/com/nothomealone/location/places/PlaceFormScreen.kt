package com.nothomealone.location.places

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.composeunstyled.UnstyledSlider
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationPlaceRoute
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.MapWithSheet
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.location_places_form_cancel
import com.nothomealone.resources.location_places_form_edit_title
import com.nothomealone.resources.location_places_form_name
import com.nothomealone.resources.location_places_form_name_required
import com.nothomealone.resources.location_places_form_new_title
import com.nothomealone.resources.location_places_form_pin_hint
import com.nothomealone.resources.location_places_form_radius
import com.nothomealone.resources.location_places_form_save
import com.nothomealone.resources.location_places_form_save_changes
import com.nothomealone.resources.location_places_form_save_failed
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.resources.location_places_place_gone_body
import com.nothomealone.resources.location_places_place_gone_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 4.2 and 4.4: New place, or Edit place for [placeId], [PlaceFormContent] wired to [viewModel]. A new place,
 * once saved, opens in place of the form, where the member picks their alerts for it; a changed one goes back to
 * its screen.
 */
@Composable
fun PlaceFormScreen(
    placeId: String?,
    navigator: ShellNavigator,
    viewModel: PlaceFormViewModel = koinViewModel(key = "location-place-form-${placeId ?: "new"}") { parametersOf(placeId) },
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
                    if (placeId == null) navigator.replace(LocationPlaceRoute(notice.placeId)) else navigator.back()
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
        snackbar = snackbar,
        actions =
            PlaceFormActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onRadiusChange = viewModel::onRadiusChange,
                onCentreChange = viewModel::onCentreChange,
                onSave = viewModel::save,
            ),
    )
}

/** What the form's controls do: [PlaceFormScreen] wires them; tests pass only those they follow. */
internal class PlaceFormActions(
    /** The back arrow and Cancel. */
    val onBack: () -> Unit = {},
    /** "Try again" on an edited place that didn't load. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onRadiusChange: (Float) -> Unit = {},
    val onCentreChange: (LatLng) -> Unit = {},
    val onSave: () -> Unit = {},
)

/**
 * The form on a phone (design 4.2 and 4.4): the map fills the top with the pin fixed in its middle and the circle
 * of the radius around it, and the sheet under it holds the name, the radius and Cancel and Save. An edited place
 * shows once it is loaded, or why it can't be.
 */
@Composable
internal fun PlaceFormContent(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: PlaceFormActions,
    modifier: Modifier = Modifier,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title =
                stringResource(
                    if (uiState.editing) Res.string.location_places_form_edit_title else Res.string.location_places_form_new_title,
                ),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (uiState.editing) {
                ScreenState(
                    state = uiState.place,
                    errorTitle = stringResource(Res.string.location_places_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted)) },
                    isEmpty = { it == null },
                    empty = { EditedPlaceGone() },
                    modifier = Modifier.fillMaxSize(),
                ) { PlaceForm(uiState, name, map, renderers, actions) }
            } else {
                PlaceForm(uiState, name, map, renderers, actions)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun PlaceForm(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: PlaceFormActions,
) {
    MapWithSheet(
        sheetFraction = SHEET_HEIGHT,
        map = { mapModifier ->
            FamilyMapArea(map, uiState.canSetUpMap, actions.onRetryMap, renderers, modifier = mapModifier) { spec ->
                PinDropMap(spec, uiState, renderers, actions.onCentreChange)
            }
        },
        sheetModifier = Modifier.testTag("location-place-form"),
    ) {
        FormFields(uiState, name, actions)
    }
}

/**
 * The map moving under a pin fixed in its middle, with the circle of the radius around the pin: drawn over the map
 * at the camera's scale, so it follows the slider and stays with the pin as the map moves.
 */
@Composable
private fun PinDropMap(
    spec: FamilyMapSpec,
    uiState: PlaceFormUiState,
    renderers: FamilyMapRenderers,
    onCentreChange: (LatLng) -> Unit,
) {
    var camera by remember { mutableStateOf<MapCamera?>(null) }
    val start = uiState.start
    // The phone's sheet has no room for the design's hint, so screen readers hear it on the map.
    val hint = stringResource(Res.string.location_places_form_pin_hint)
    Box(
        modifier =
            Modifier
                .fillMaxSize()
                .clipToBounds()
                .semantics { contentDescription = hint }
                .testTag("location-place-form-map"),
    ) {
        FamilyMap(
            spec = spec,
            markers = emptyList(),
            // Keyed once, so the camera frames the start and never again: the member moves the map from there.
            focus = start?.let { MapFocus.Area(it, uiState.radiusMeters.toDouble(), key = FORM_FOCUS) } ?: MapFocus.Everything(),
            onCameraMove = { moved ->
                camera = moved
                onCentreChange(moved.centre)
            },
            renderers = renderers,
            modifier = Modifier.fillMaxSize(),
        )
        camera?.let { RadiusCircle((uiState.radiusMeters / it.metresPerDp).toFloat(), Modifier.fillMaxSize()) }
        Icon(
            icon = Res.drawable.ic_map_pin,
            contentDescription = null,
            size = PIN_SIZE,
            tint = NhaTheme.colors.brand,
            // The pin's tip, not its middle, marks the spot.
            modifier = Modifier.align(Alignment.Center).offset(y = -PIN_SIZE / 2),
        )
    }
}

/** The place's circle, [radiusDp] around the middle. */
@Composable
private fun RadiusCircle(
    radiusDp: Float,
    modifier: Modifier,
) {
    val colour = NhaTheme.colors.info
    Canvas(modifier = modifier) {
        val radius = radiusDp.dp.toPx()
        drawCircle(colour.copy(alpha = CIRCLE_FILL_OPACITY), radius)
        drawCircle(colour.copy(alpha = CIRCLE_STROKE_OPACITY), radius, style = Stroke(width = NhaSpacing.space0Point5.toPx()))
    }
}

/** The sheet: the name and "Radius · 150 m" with its slider, then Cancel and Save. */
@Composable
private fun FormFields(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    actions: PlaceFormActions,
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            val nameMissing = uiState.checked && name.text.isBlank()
            Field(
                label = stringResource(Res.string.location_places_form_name),
                error = if (nameMissing) stringResource(Res.string.location_places_form_name_required) else null,
            ) { control ->
                Input(
                    state = name,
                    field = control,
                    modifier = Modifier.testTag("location-place-form-name"),
                    inputTransformation = InputTransformation.maxLength(PlaceLimits.NAME_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                )
            }
            RadiusField(uiState.radiusMeters, actions.onRadiusChange)
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Button(
                text = stringResource(Res.string.location_places_form_cancel),
                onClick = actions.onBack,
                variant = ButtonVariant.Secondary,
                modifier = Modifier.testTag("location-place-form-cancel"),
            )
            Button(
                text =
                    stringResource(
                        if (uiState.editing) Res.string.location_places_form_save_changes else Res.string.location_places_form_save,
                    ),
                onClick = actions.onSave,
                enabled = uiState.canSave,
                loading = uiState.saving,
                modifier = Modifier.weight(1f).testTag("location-place-form-save"),
            )
        }
    }
}

/** "Radius · 150 m" over a slider from 50 m to 1 km. */
@Composable
private fun RadiusField(
    radiusMeters: Int,
    onRadiusChange: (Float) -> Unit,
) {
    val radius = stringResource(Res.string.location_places_form_radius)
    val shown = radiusText(radiusMeters)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Text(text = "$radius$LINE_SEPARATOR$shown", style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
        RadiusSlider(radiusMeters, onRadiusChange, label = radius)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            SliderEnd(radiusText(PlaceLimits.RADIUS_MIN))
            SliderEnd(radiusText(PlaceLimits.RADIUS_MAX))
        }
    }
}

@Composable
private fun SliderEnd(text: String) {
    Text(text = text, style = NhaTheme.typography.caption, color = NhaTheme.colors.subtleForeground)
}

/**
 * The radius's slider, on Unstyled Slider: a track filled up to the value in the indicator colour, and a round
 * thumb; the arrow keys move it, and screen readers hear it as [label] with its value.
 */
@Composable
private fun RadiusSlider(
    radiusMeters: Int,
    onRadiusChange: (Float) -> Unit,
    label: String,
) {
    val colors = NhaTheme.colors
    UnstyledSlider(
        value = radiusMeters.toFloat(),
        onValueChange = onRadiusChange,
        valueRange = PlaceLimits.RADIUS_MIN.toFloat()..PlaceLimits.RADIUS_MAX.toFloat(),
        modifier =
            Modifier
                .fillMaxWidth()
                .height(NhaSpacing.space12)
                .semantics { contentDescription = label }
                .testTag("location-place-form-radius"),
        track = { state ->
            Box(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space1Point5).background(colors.muted, CircleShape)) {
                Box(
                    modifier =
                        Modifier
                            .fillMaxWidth(state.fraction)
                            .height(NhaSpacing.space1Point5)
                            .background(colors.indicator, CircleShape),
                )
            }
        },
        thumb = {
            Box(modifier = Modifier.size(NhaSpacing.space6).background(colors.indicator, CircleShape))
        },
    )
}

/** An edited place that was deleted meanwhile. */
@Composable
private fun EditedPlaceGone() {
    Column(modifier = Modifier.fillMaxSize().padding(top = NhaSpacing.space8)) {
        EmptyState(
            icon = Res.drawable.ic_map_pin_off,
            title = stringResource(Res.string.location_places_place_gone_title),
            text = stringResource(Res.string.location_places_place_gone_body),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** The sheet's share of the screen under the top bar, as the phone frames draw it. */
private const val SHEET_HEIGHT = 0.5f
private const val FORM_FOCUS = "place-form"
private val PIN_SIZE = NhaSpacing.space10
private const val CIRCLE_FILL_OPACITY = 0.14f
private const val CIRCLE_STROKE_OPACITY = 0.8f
