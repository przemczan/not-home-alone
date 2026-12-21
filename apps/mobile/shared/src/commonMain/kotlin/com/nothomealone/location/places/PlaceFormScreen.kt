package com.nothomealone.location.places

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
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
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.composeunstyled.UnstyledSlider
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationAddPlaceRoute
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.PlaceIcon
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
import com.nothomealone.resources.ic_hand
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_places_card_close
import com.nothomealone.resources.location_places_form_cancel
import com.nothomealone.resources.location_places_form_edit_title
import com.nothomealone.resources.location_places_form_icon
import com.nothomealone.resources.location_places_form_name
import com.nothomealone.resources.location_places_form_name_required
import com.nothomealone.resources.location_places_form_new_title
import com.nothomealone.resources.location_places_form_radius
import com.nothomealone.resources.location_places_form_save
import com.nothomealone.resources.location_places_form_save_changes
import com.nothomealone.resources.location_places_form_save_failed
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.resources.location_places_pin_change
import com.nothomealone.resources.location_places_pin_drag_hint
import com.nothomealone.resources.location_places_pin_name_hint
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * B.6 of docs/location/design/redesign.html: New place, from [from], or Edit place for [placeId], [PlaceFormContent]
 * wired to [viewModel]. A new place, once saved, opens on the map with its card, where Tell me when is the next thing
 * the member sees; a changed one goes back. Change goes back to the search with the words still in it.
 */
@Composable
fun PlaceFormScreen(
    placeId: String?,
    navigator: ShellNavigator,
    from: NewPlaceFrom = NewPlaceFrom(),
    viewModel: PlaceFormViewModel = koinViewModel(key = "location-place-form-${placeId ?: "new"}") { parametersOf(placeId, from) },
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
                    if (placeId == null) navigator.showPlaceOnMap(notice.placeId, added = true) else navigator.back()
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
                onChangeAddress = { navigator.replace(LocationAddPlaceRoute(from.query)) },
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onIconChange = viewModel::onIconChange,
                onRadiusChange = viewModel::onRadiusChange,
                onCentreChange = viewModel::onCentreChange,
                onSave = viewModel::save,
            ),
    )
}

/** What the form's controls do: [PlaceFormScreen] wires them; tests pass only those they follow. */
internal class PlaceFormActions(
    /** Close and Cancel. */
    val onBack: () -> Unit = {},
    /** Change, on the address: back to the search. */
    val onChangeAddress: () -> Unit = {},
    /** "Try again" on an edited place that didn't load. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onIconChange: (PlaceIcon) -> Unit = {},
    val onRadiusChange: (Float) -> Unit = {},
    val onCentreChange: (LatLng) -> Unit = {},
    val onSave: () -> Unit = {},
)

/**
 * The form on a phone (B.6): the map fills the top with the pin fixed in its middle, the circle of the radius around
 * it and "Drag the map to move the pin" over it; the sheet under it holds "New place" or "Edit place" with Close, the
 * address found with Change, the name, the icon, the radius, and Cancel and Save place, which waits for a name. An
 * edited place shows once it is loaded, or why it can't be.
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
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        if (uiState.editing) {
            ScreenState(
                state = uiState.place,
                errorTitle = stringResource(Res.string.location_places_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted)) },
                isEmpty = { it == null },
                empty = { Box(modifier = Modifier.statusBarsPadding()) { PlaceGone(onClose = actions.onBack) } },
                modifier = Modifier.fillMaxSize(),
            ) { PlaceForm(uiState, name, map, renderers, actions) }
        } else {
            PlaceForm(uiState, name, map, renderers, actions)
        }
        SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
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
        sheetFraction = if (uiState.address != null) SHEET_WITH_ADDRESS else SHEET_HEIGHT,
        map = { mapModifier ->
            FamilyMapArea(map, uiState.canSetUpMap, actions.onRetryMap, renderers, modifier = mapModifier) { spec ->
                PinDropMap(spec, uiState, renderers, actions.onCentreChange)
            }
        },
        overMap = { DragHint() },
        sheetModifier = Modifier.testTag("location-place-form"),
    ) {
        FormSheet(uiState, name, actions)
    }
}

/** "Drag the map to move the pin", a chip at the top of the map. */
@Composable
private fun BoxScope.DragHint() {
    val colors = NhaTheme.colors
    Row(
        modifier =
            Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(top = NhaSpacing.space3)
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .height(NhaSpacing.space8 + NhaSpacing.space1)
                .background(colors.card, CircleShape)
                .border(NhaBorderWidth.borderWidth, colors.border, CircleShape)
                .padding(start = NhaSpacing.space2Point5, end = NhaSpacing.space3Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_hand, contentDescription = null, size = NhaSpacing.space4Point5, tint = colors.mutedForeground)
        Text(text = stringResource(Res.string.location_places_pin_drag_hint), style = NhaTheme.typography.label, color = colors.foreground)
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
    val hint = stringResource(Res.string.location_places_pin_drag_hint)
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
        DropPin(modifier = Modifier.align(Alignment.Center).offset(y = -PIN_SIZE / 2))
    }
}

/** The design's `.drop-pin`: the brand's pin with a shadow on the ground under its tip. */
@Composable
private fun DropPin(modifier: Modifier = Modifier) {
    Box(modifier = modifier, contentAlignment = Alignment.BottomCenter) {
        Canvas(modifier = Modifier.size(width = NhaSpacing.space2Point5, height = NhaSpacing.space1).offset(y = NhaSpacing.space0Point5)) {
            drawOval(PIN_SHADOW.copy(alpha = PIN_SHADOW_ALPHA))
        }
        Icon(icon = Res.drawable.ic_map_pin, contentDescription = null, size = PIN_SIZE, tint = NhaTheme.colors.brand)
    }
}

/** The new place's circle, [radiusDp] around the middle, in the brand's colour while it's placed. */
@Composable
private fun RadiusCircle(
    radiusDp: Float,
    modifier: Modifier,
) {
    val colour = NhaTheme.colors.brand
    Canvas(modifier = modifier) {
        val radius = radiusDp.dp.toPx()
        drawCircle(colour.copy(alpha = CIRCLE_FILL_OPACITY), radius, center = Offset(size.width / 2, size.height / 2))
        drawCircle(colour, radius, style = Stroke(width = NhaSpacing.space0Point5.toPx()))
    }
}

/** The sheet: its head, the fields that scroll, and Cancel and Save place at its foot. */
@Composable
private fun ColumnScope.FormSheet(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    actions: PlaceFormActions,
) {
    SheetHead(
        if (uiState.editing) Res.string.location_places_form_edit_title else Res.string.location_places_form_new_title,
        actions.onBack,
    )
    Column(
        modifier =
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1Point5),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
    ) {
        uiState.address?.let { AddressRow(it, actions.onChangeAddress) }
        NameField(uiState, name)
        IconPicker(uiState.icon, actions.onIconChange)
        RadiusField(uiState.radiusMeters, actions.onRadiusChange)
    }
    FormFoot(uiState, name, actions)
}

@Composable
private fun SheetHead(
    title: StringResource,
    onClose: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space12).padding(start = NhaSpacing.space4, end = NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(title),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.location_places_card_close),
            onClick = onClose,
            modifier = Modifier.testTag("location-place-form-close"),
        )
    }
}

/** The search result the place is made at: its tile, name and area, and Change. */
@Composable
private fun AddressRow(
    address: FoundAt,
    onChange: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().testTag("location-place-form-address"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PlaceTile((address.kind ?: AddressKind.Address).drawable, tone = PlaceTileTone.OnMap)
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = address.name,
                style = NhaTheme.typography.body,
                fontWeight = NhaFontWeight.weightMedium,
                color = NhaTheme.colors.foreground,
            )
            if (address.area.isNotEmpty()) {
                Text(text = address.area, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
            }
        }
        Button(
            text = stringResource(Res.string.location_places_pin_change),
            onClick = onChange,
            variant = ButtonVariant.Ghost,
            modifier = Modifier.testTag("location-place-form-change"),
        )
    }
}

@Composable
private fun NameField(
    uiState: PlaceFormUiState,
    name: TextFieldState,
) {
    val nameMissing = uiState.checked && name.text.isBlank()
    Field(
        label = stringResource(Res.string.location_places_form_name),
        error = if (nameMissing) stringResource(Res.string.location_places_form_name_required) else null,
    ) { control ->
        Input(
            state = name,
            field = control,
            placeholder = stringResource(Res.string.location_places_pin_name_hint),
            modifier = Modifier.testTag("location-place-form-name"),
            inputTransformation = InputTransformation.maxLength(PlaceLimits.NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
        )
    }
}

/** "Icon": the eight icons as a radio row, the picked one ringed. */
@Composable
private fun IconPicker(
    picked: PlaceIcon,
    onPick: (PlaceIcon) -> Unit,
) {
    val label = stringResource(Res.string.location_places_form_icon)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        FieldLabel(label)
        Row(modifier = Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = label }) {
            PlaceIcon.entries.forEach { icon -> IconChoice(icon, icon == picked, onPick, Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun IconChoice(
    icon: PlaceIcon,
    selected: Boolean,
    onPick: (PlaceIcon) -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val name = stringResource(icon.label)
    Box(
        modifier =
            modifier
                .height(NhaSpacing.space12)
                .selectable(
                    selected = selected,
                    interactionSource = null,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = { onPick(icon) },
                ).semantics { contentDescription = name }
                .testTag("location-place-form-icon-${icon.name.lowercase()}"),
        contentAlignment = Alignment.Center,
    ) {
        // The picked one is ringed in the info colour, a gap of the sheet's colour between.
        val ring =
            if (selected) {
                Modifier
                    .border(NhaSpacing.space0Point5, colors.infoForeground, CircleShape)
                    .padding(NhaSpacing.space1)
            } else {
                Modifier
            }
        Box(
            modifier = ring.size(ICON_CHOICE_SIZE).background(if (selected) colors.infoSubtle else colors.secondary, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                icon = icon.drawable,
                contentDescription = null,
                size = NhaSpacing.space4Point5,
                tint = if (selected) colors.infoForeground else colors.mutedForeground,
            )
        }
    }
}

@Composable
private fun FieldLabel(
    text: String,
    value: String? = null,
) {
    Row {
        Text(text = text, style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
        if (value != null) Text(text = "$LINE_SEPARATOR$value", style = NhaTheme.typography.label, color = NhaTheme.colors.mutedForeground)
    }
}

/** "Radius · 150 m" over a slider from 50 m to 1 km. */
@Composable
private fun RadiusField(
    radiusMeters: Int,
    onRadiusChange: (Float) -> Unit,
) {
    val radius = stringResource(Res.string.location_places_form_radius)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        FieldLabel(radius, radiusText(radiusMeters))
        RadiusSlider(radiusMeters, onRadiusChange, label = radius)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            SliderEnd(radiusText(PlaceLimits.RADIUS_MIN))
            SliderEnd(radiusText(PlaceLimits.RADIUS_MAX))
        }
    }
}

@Composable
private fun SliderEnd(text: String) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.subtleForeground)
}

/**
 * The radius's slider, on Unstyled Slider: a 4 dp track filled up to the value in the indicator colour, and a white
 * round knob ringed in it; the arrow keys move it, and screen readers hear it as [label] with its value.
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
                .height(NhaSpacing.space10)
                .semantics { contentDescription = label }
                .testTag("location-place-form-radius"),
        track = { state ->
            Box(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space1).background(colors.secondary, CircleShape)) {
                Box(
                    modifier =
                        Modifier
                            .fillMaxWidth(state.fraction)
                            .height(NhaSpacing.space1)
                            .background(colors.indicator, CircleShape),
                )
            }
        },
        thumb = {
            Box(
                modifier =
                    Modifier
                        .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                        .size(NhaSpacing.space6)
                        .background(colors.brandForeground, CircleShape)
                        .border(NhaSpacing.space0Point5, colors.indicator, CircleShape),
            )
        },
    )
}

/** Cancel and Save place, over a hairline; Save waits for a name and for the pin's spot. */
@Composable
private fun FormFoot(
    uiState: PlaceFormUiState,
    name: TextFieldState,
    actions: PlaceFormActions,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.borderSubtle)
                .padding(top = NhaBorderWidth.borderWidth)
                .background(NhaTheme.colors.popover)
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Button(
            text = stringResource(Res.string.location_places_form_cancel),
            onClick = actions.onBack,
            variant = ButtonVariant.Secondary,
            modifier = Modifier.weight(CANCEL_SHARE).testTag("location-place-form-cancel"),
        )
        Button(
            text =
                stringResource(
                    if (uiState.editing) Res.string.location_places_form_save_changes else Res.string.location_places_form_save,
                ),
            onClick = actions.onSave,
            enabled = uiState.canSave(name.text),
            loading = uiState.saving,
            modifier = Modifier.weight(SAVE_SHARE).testTag("location-place-form-save"),
        )
    }
}

/** The sheet's share of the screen, as B.6's frame draws it; more with the address on top. */
private const val SHEET_HEIGHT = 0.56f
private const val SHEET_WITH_ADDRESS = 0.64f
private const val FORM_FOCUS = "place-form"
private val PIN_SIZE = NhaSpacing.space10
private val ICON_CHOICE_SIZE = NhaSpacing.space8 + NhaSpacing.space1
private const val CIRCLE_FILL_OPACITY = 0.12f
private const val PIN_SHADOW_ALPHA = 0.3f
private val PIN_SHADOW = Color.Black

/** Cancel and Save share the foot 1 to 1.6, as the design's. */
private const val CANCEL_SHARE = 1f
private const val SAVE_SHARE = 1.6f
