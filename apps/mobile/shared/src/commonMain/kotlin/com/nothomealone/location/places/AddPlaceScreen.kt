package com.nothomealone.location.places

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationRoute
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.ui.mapLanguageOf
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_navigation
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.ic_search_x
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_places_search_already_added
import com.nothomealone.resources.location_places_search_clear
import com.nothomealone.resources.location_places_search_failed
import com.nothomealone.resources.location_places_search_family_places
import com.nothomealone.resources.location_places_search_field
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
import com.nothomealone.resources.location_places_search_on_the_map
import com.nothomealone.resources.location_places_search_pick_on_map
import com.nothomealone.resources.location_places_search_pick_on_map_hint
import com.nothomealone.resources.location_places_search_retry
import com.nothomealone.resources.location_places_search_source_hosted
import com.nothomealone.resources.location_places_search_source_map_file
import com.nothomealone.resources.location_places_search_title
import com.nothomealone.resources.location_places_search_where_iam
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheetSurface
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * B.5 of docs/location/design/redesign.html, "Add a place": [AddPlaceContent] wired to [viewModel], the field focused so
 * the keyboard comes up. A result, "Use where I am now" and "Pick on the map" each go on to B.6 in this screen's place,
 * so saving lands back on the map; one of the family's places opens its card on the map.
 */
@Composable
fun AddPlaceScreen(
    query: String,
    navigator: ShellNavigator,
    viewModel: AddPlaceViewModel = koinViewModel(key = "location-add-place") { parametersOf(query) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val language = mapLanguageOf(LocalAppLanguage.current ?: Locale.current.language)
    LaunchedEffect(viewModel, language) {
        snapshotFlow { "${viewModel.query.text}" }.collect { viewModel.onQueryChange(it, language) }
    }
    AddPlaceContent(
        uiState = uiState,
        query = viewModel.query,
        actions =
            AddPlaceActions(
                onClose = navigator::back,
                onUseWhereIAm = {
                    uiState.yourPosition?.let { here ->
                        navigator.replace(LocationNewPlaceRoute(here.latitude, here.longitude, query = uiState.words))
                    }
                },
                onPickOnMap = { navigator.replace(LocationNewPlaceRoute(query = uiState.words)) },
                onFamilyPlace = { placeId -> navigator.showPlaceOnMap(placeId) },
                onResult = { result -> navigator.replace(newPlaceRouteFor(result, uiState.words)) },
                onRetry = viewModel::retry,
            ),
    )
}

/**
 * Closes the add screen under the current one and opens the map with [placeId]'s card, [added] when it was just added:
 * the add screens only ever stand one deep over the map, as each goes on in the one before's place.
 */
internal fun ShellNavigator.showPlaceOnMap(
    placeId: String,
    added: Boolean = false,
) {
    back()
    replace(LocationRoute(placeId = placeId, placeAdded = added))
}

/** What the search's controls do: [AddPlaceScreen] wires them; tests pass only those they follow. */
internal class AddPlaceActions(
    val onClose: () -> Unit = {},
    val onUseWhereIAm: () -> Unit = {},
    val onPickOnMap: () -> Unit = {},
    val onFamilyPlace: (placeId: String) -> Unit = {},
    val onResult: (AddressResult) -> Unit = {},
    val onRetry: () -> Unit = {},
)

/**
 * The search as drawn (B.5): a tall sheet over the dimmed map with its handle, "Add a place" and Close, the search
 * field, and under it the two other ways in until the third letter; then the family's places that match, the results on
 * the map nearest first with the matching letters in bold, or why nothing was found, and where the search ran.
 * [focusOnOpen] brings the keyboard up, as on a phone; the screenshots leave it down.
 */
@Composable
internal fun AddPlaceContent(
    uiState: AddPlaceUiState,
    query: TextFieldState,
    actions: AddPlaceActions,
    modifier: Modifier = Modifier,
    focusOnOpen: Boolean = true,
) {
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.muted).background(NhaTheme.colors.overlay)) {
        BottomSheetSurface(
            title = stringResource(Res.string.location_places_search_title),
            onClose = actions.onClose,
            fullHeight = true,
            scrollContent = false,
            bottomInsets = WindowInsets.ime.union(WindowInsets.navigationBars),
            modifier =
                Modifier
                    .statusBarsPadding()
                    .padding(top = NhaSpacing.space6)
                    .fillMaxSize()
                    .testTag("location-add-place-sheet"),
        ) {
            SearchField(query, focusOnOpen)
            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth().testTag("location-add-place-results")) {
                searchSections(uiState, actions)
            }
        }
    }
}

/**
 * The search field: the magnifier, the words, and Clear once there are any. The keyboard's Search puts the keyboard
 * away, as the results come while typing; the words stop at what the server searches.
 */
@Composable
private fun SearchField(
    query: TextFieldState,
    focusOnOpen: Boolean,
) {
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }
    Box(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space2),
        contentAlignment = Alignment.CenterEnd,
    ) {
        Input(
            state = query,
            placeholder = stringResource(Res.string.location_places_search_field),
            leadingIcon = Res.drawable.ic_search,
            contentDescription = stringResource(Res.string.location_places_search_field),
            inputTransformation = InputTransformation.maxLength(PlaceLimits.SEARCH_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            onKeyboardAction = { keyboard?.hide() },
            modifier = Modifier.fillMaxWidth().focusRequester(focus).testTag("location-add-place-field"),
        )
        if (query.text.isNotEmpty()) {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.location_places_search_clear),
                onClick = { query.clearText() },
                modifier = Modifier.testTag("location-add-place-clear"),
            )
        }
    }
}

/** What shows under the field, in order. */
private fun LazyListScope.searchSections(
    uiState: AddPlaceUiState,
    actions: AddPlaceActions,
) {
    val results = uiState.results
    if (uiState.showsWaysIn) {
        // Without a position the member shared, such as with sharing off, there is no "where I am" to use.
        if (uiState.canUseWhereIAm) item(key = "where-i-am") { WhereIAmRow(uiState, actions.onUseWhereIAm) }
        item(key = "pick-on-map") { PickOnMapRow(actions.onPickOnMap) }
    }
    when {
        results == AddressResults.Failed -> item(key = "failed") { SearchFailed(actions.onRetry) }
        uiState.nothingFound -> item(key = "nothing") { NothingFound((results as AddressResults.Shown).source, actions.onPickOnMap) }
        results != AddressResults.NowhereToSearch -> foundSections(uiState, actions)
    }
    val source = uiState.source
    if (source != null && results != AddressResults.NowhereToSearch && results != AddressResults.Failed) {
        item(key = "source") { SourceLine(source) }
    }
}

/** "Your family's places", then "On the map". */
private fun LazyListScope.foundSections(
    uiState: AddPlaceUiState,
    actions: AddPlaceActions,
) {
    if (uiState.family.isNotEmpty()) {
        item(key = "family-title") { Overline(stringResource(Res.string.location_places_search_family_places)) }
        items(uiState.family, key = { "family-${it.place.id}" }) { found -> FamilyPlaceRow(found, actions.onFamilyPlace) }
    }
    val shown = (uiState.results as? AddressResults.Shown)?.results.orEmpty()
    if (shown.isNotEmpty()) {
        item(key = "map-title") { Overline(stringResource(Res.string.location_places_search_on_the_map)) }
        // By place in the list: two results may share a name and a spot, and a lazy list's keys must differ.
        itemsIndexed(shown, key = { index, _ -> "result-$index" }) { _, found -> FoundAddressRow(found, actions.onResult) }
    }
}

/** "Use where I am now", with "near Marszałkowska, Śródmieście" when the map knows where the member last was. */
@Composable
private fun WhereIAmRow(
    uiState: AddPlaceUiState,
    onClick: () -> Unit,
) {
    SearchRow(
        leading = { WayInIcon(Res.drawable.ic_navigation) },
        title = AnnotatedString(stringResource(Res.string.location_places_search_where_iam)),
        line = placeNameText(uiState.yourPlaceName)?.let(::AnnotatedString),
        trailing = { Chevron() },
        onClick = onClick,
        modifier = Modifier.testTag("location-add-place-where-i-am"),
    )
}

@Composable
private fun PickOnMapRow(onClick: () -> Unit) {
    SearchRow(
        leading = { WayInIcon(Res.drawable.ic_map_pin) },
        title = AnnotatedString(stringResource(Res.string.location_places_search_pick_on_map)),
        line = AnnotatedString(stringResource(Res.string.location_places_search_pick_on_map_hint)),
        trailing = { Chevron() },
        onClick = onClick,
        modifier = Modifier.testTag("location-add-place-pick-on-map"),
    )
}

/** One of the family's places: "School", "Already added · Ola is here now"; it opens its card. */
@Composable
private fun FamilyPlaceRow(
    found: FamilyPlaceResult,
    onOpen: (placeId: String) -> Unit,
) {
    val place = found.place
    SearchRow(
        leading = { PlaceTile(place.icon.drawable) },
        title = highlighted(place.name, found.matches),
        line = hereNowLine(found.hereNow, prefix = stringResource(Res.string.location_places_search_already_added)),
        trailing = { Chevron() },
        onClick = { onOpen(place.id) },
        modifier = Modifier.testTag("location-add-place-family-${place.id}"),
    )
}

/** A result on the map: its kind's tile, its name with the matching letters bold, its kind and area, and how far it is. */
@Composable
private fun FoundAddressRow(
    found: FoundAddress,
    onPick: (AddressResult) -> Unit,
) {
    val result = found.result
    SearchRow(
        leading = { PlaceTile(result.kind.drawable, tone = PlaceTileTone.OnMap) },
        title = highlighted(result.name, found.matches),
        line = resultLine(result)?.let(::AnnotatedString),
        trailing = {
            found.distanceMetres?.let {
                Text(
                    text = distanceText(it),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                    singleLine = true,
                )
            }
        },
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

/** [text] with the letters of [matches] in bold. */
@Composable
private fun highlighted(
    text: String,
    matches: List<IntRange>,
): AnnotatedString =
    buildAnnotatedString {
        append(text)
        matches.forEach { addStyle(SpanStyle(fontWeight = NhaFontWeight.weightSemibold), it.first, it.last + 1) }
    }

/**
 * A row of the search: a tile or icon, a title and a line under it, and what stands at its end, at least 56 dp high, a
 * button to screen readers.
 */
@Composable
private fun SearchRow(
    leading: @Composable () -> Unit,
    title: AnnotatedString,
    line: AnnotatedString?,
    trailing: @Composable () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) NhaTheme.colors.accentPressed else NhaTheme.colors.popover),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
            leading()
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (line != null) {
                    Text(
                        text = line,
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            trailing()
        }
    }
}

/** The design's `.lead-ic`: a way in's icon in a 32 dp circle. */
@Composable
private fun WayInIcon(icon: DrawableResource) {
    Box(
        modifier = Modifier.size(NhaSpacing.space8).background(NhaTheme.colors.secondary, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4Point5, tint = NhaTheme.colors.mutedForeground)
    }
}

@Composable
private fun Chevron() {
    Icon(icon = Res.drawable.ic_chevron_right, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.subtleForeground)
}

/** Nothing matched: where it looked, what it knows, and Pick on the map. */
@Composable
private fun NothingFound(
    source: AddressSearchSource,
    onPickOnMap: () -> Unit,
) {
    EmptyState(
        icon = Res.drawable.ic_search_x,
        title =
            providerName(source)?.let { stringResource(Res.string.location_places_search_nothing_with, it) }
                ?: stringResource(Res.string.location_places_search_nothing_on_map),
        text = stringResource(Res.string.location_places_search_nothing_body),
        modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space4).testTag("location-add-place-nothing"),
        action = {
            Button(
                text = stringResource(Res.string.location_places_search_pick_on_map),
                onClick = onPickOnMap,
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_map_pin,
            )
        },
    )
}

/** The search couldn't run: why, with Try again. */
@Composable
private fun SearchFailed(onRetry: () -> Unit) {
    Alert(
        text = stringResource(Res.string.location_places_search_failed),
        variant = AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("location-add-place-failed"),
        action = {
            Button(text = stringResource(Res.string.location_places_search_retry), onClick = onRetry, variant = ButtonVariant.Secondary)
        },
    )
}

/** Where the search ran, and where what's typed goes. */
@Composable
private fun SourceLine(source: AddressSearchSource) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Icon(
            icon = Res.drawable.ic_info,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = NhaTheme.colors.subtleForeground,
            modifier = Modifier.padding(top = NhaSpacing.space0Point5),
        )
        Text(
            text = searchSourceText(source),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.testTag("location-add-place-source"),
        )
    }
}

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
