package com.nothomealone.location.places

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.intl.Locale
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.location.LocationEditPlaceRoute
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationPlaceRoute
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.ui.mapLanguageOf
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.location_phone_connections_choose_aplace
import com.nothomealone.resources.location_phone_places_add_typed
import com.nothomealone.resources.location_phone_places_alerts_arrive
import com.nothomealone.resources.location_phone_places_alerts_both
import com.nothomealone.resources.location_phone_places_alerts_leave
import com.nothomealone.resources.location_phone_places_around
import com.nothomealone.resources.location_phone_places_count
import com.nothomealone.resources.location_phone_places_empty_text
import com.nothomealone.resources.location_phone_places_empty_view_only
import com.nothomealone.resources.location_phone_places_find
import com.nothomealone.resources.location_phone_places_find_or_add
import com.nothomealone.resources.location_phone_places_getting
import com.nothomealone.resources.location_phone_places_in_use
import com.nothomealone.resources.location_phone_places_no_match
import com.nothomealone.resources.location_phone_places_none_yet
import com.nothomealone.resources.location_phone_places_not_loaded
import com.nothomealone.resources.location_phone_places_other_places
import com.nothomealone.resources.location_phone_places_someone_here
import com.nothomealone.resources.location_places_connections_badge
import com.nothomealone.resources.location_places_connections_none_ticked
import com.nothomealone.resources.location_places_connections_which
import com.nothomealone.resources.location_places_empty_title
import com.nothomealone.resources.location_places_list_label
import com.nothomealone.resources.location_places_no_alerts
import com.nothomealone.resources.location_places_search_field
import com.nothomealone.resources.location_places_search_title
import com.nothomealone.resources.location_places_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.DesignSurface
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The family's places, opened from the map's options: [PlacesContent] wired to its view models. What the search finds
 * goes on to the new place's form over it, so Back returns to the search; once the place is saved the search is done.
 */
@Composable
fun PlacesScreen(
    navigator: ShellNavigator,
    viewModel: PlacesViewModel = koinViewModel(key = "location-places"),
    searchViewModel: AddPlaceViewModel = koinViewModel(key = "location-add-place"),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val search by searchViewModel.uiState.collectAsStateWithLifecycle()
    val language = mapLanguageOf(LocalAppLanguage.current ?: Locale.current.language)
    LaunchedEffect(searchViewModel, language) {
        snapshotFlow { "${searchViewModel.query.text}" }.collect { searchViewModel.onQueryChange(it, language) }
    }
    PlacesContent(
        uiState = uiState,
        search = search,
        searchText = searchViewModel.query,
        offlineStatus = rememberOfflineStatus(uiState.places),
        actions =
            PlacesActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onOpen = { navigator.push(LocationPlaceRoute(it)) },
                onTick = { navigator.push(LocationEditPlaceRoute(it, startsTicked = true)) },
                search =
                    AddPlaceActions(
                        onUseWhereIAm = {
                            search.yourPosition?.let { navigator.push(LocationNewPlaceRoute(it.latitude, it.longitude)) }
                        },
                        onPickOnMap = { navigator.push(LocationNewPlaceRoute()) },
                        onResult = { navigator.push(newPlaceRouteFor(it)) },
                        onRetry = searchViewModel::retry,
                    ),
            ),
    )
}

/** What the list's controls do: [PlacesScreen] wires them; tests pass only those they follow. */
internal class PlacesActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (placeId: String) -> Unit = {},
    /** A place chosen for connections: its form, ready to save with the tick. */
    val onTick: (placeId: String) -> Unit = {},
    val search: AddPlaceActions = AddPlaceActions(),
)

/** What the search for a place to add does. */
internal class AddPlaceActions(
    val onUseWhereIAm: () -> Unit = {},
    val onPickOnMap: () -> Unit = {},
    val onResult: (AddressResult) -> Unit = {},
    val onRetry: () -> Unit = {},
)

/**
 * The places as drawn from [uiState]: those someone is at first, then the others, each with the member's alerts for it.
 * The dock's field finds a place by its name, and for a member with edit offers to add what is typed; that and the plus
 * open the [search] in a panel of its own, with its own text in [searchText]. While no place is ticked for connections,
 * the next step lets a Parent choose one.
 */
@Composable
internal fun PlacesContent(
    uiState: PlacesUiState,
    search: AddPlaceUiState,
    searchText: TextFieldState,
    actions: PlacesActions,
    timeZone: TimeZone = deviceTimeZone(),
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val find = rememberFindText()
    val places = (uiState.places as? LoadState.Content)?.data
    var searching by rememberSaveable { mutableStateOf(false) }
    var ticking by rememberSaveable { mutableStateOf(false) }

    fun closeSearch() {
        searching = false
        searchText.clearText()
    }

    fun openSearch(words: String) {
        find.clear()
        searchText.setTextAndPlaceCursorAtEnd(words)
        searching = true
    }
    val mayAdd = uiState.canEdit && places != null

    fun open(placeId: String) {
        find.clear()
        actions.onOpen(placeId)
    }
    ScreenLayout(
        title = stringResource(Res.string.location_places_title),
        status = offlineStatus ?: placesStatus(uiState.places, timeZone),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                nextStep =
                    if (uiState.noneTicked && !places.isNullOrEmpty()) {
                        DockNextStep(
                            text = stringResource(Res.string.location_phone_connections_choose_aplace),
                            icon = Res.drawable.ic_plug,
                            onClick = { ticking = true },
                        )
                    } else {
                        null
                    },
                panel =
                    when {
                        searching && places != null -> {
                            addPlacePanel(
                                search,
                                actions.search,
                                onOpen = actions.onOpen,
                                onClose = ::closeSearch,
                            )
                        }

                        ticking && places != null -> {
                            tickPanel(places, onTick = actions.onTick, onClose = { ticking = false })
                        }

                        find.open && places != null -> {
                            foundPanel(find, places, onOpen = ::open, onAdd = ::openSearch.takeIf { mayAdd })
                        }

                        else -> {
                            null
                        }
                    },
            ) {
                PlacesRow(
                    failed = uiState.places is LoadState.Error,
                    searchText = searchText.takeIf { searching },
                    find = find,
                    onAdd = ::openSearch.takeIf { mayAdd },
                    onRefresh = actions.onRefresh,
                )
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { PlacesBody(uiState, padding, onOpen = ::open) }
    }
}

@Composable
private fun placesStatus(
    state: LoadState<List<PlaceRow>>,
    timeZone: TimeZone,
): ScreenStatus =
    when (state) {
        LoadState.Loading -> {
            gettingStatus(Res.string.location_phone_places_getting)
        }

        is LoadState.Error -> {
            couldNotLoadStatus()
        }

        is LoadState.Content -> {
            val count = state.data.size
            val inUse = state.data.count { it.hereNow.isNotEmpty() }
            when {
                state.staleError != null -> {
                    couldNotLoadStatus(asOf = clockTime(state.loadedAt, timeZone))
                }

                count == 0 -> {
                    ScreenStatus(stringResource(Res.string.location_phone_places_none_yet))
                }

                else -> {
                    val counted = pluralStringResource(Res.plurals.location_phone_places_count, count, count)
                    val used = stringResource(Res.string.location_phone_places_in_use, inUse.toString())
                    ScreenStatus(if (inUse == 0) counted else counted + LINE_SEPARATOR + used)
                }
            }
        }
    }

@Composable
private fun PlacesBody(
    uiState: PlacesUiState,
    padding: PaddingValues,
    onOpen: (placeId: String) -> Unit,
) {
    when (val places = uiState.places) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_map_pin,
                title = stringResource(Res.string.location_phone_places_not_loaded),
                text = stringResource(loadErrorReason(places.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (places.data.isEmpty()) {
                ScreenMessage(
                    icon = Res.drawable.ic_map_pin,
                    title = stringResource(Res.string.location_places_empty_title),
                    text =
                        stringResource(
                            if (uiState.canEdit) {
                                Res.string.location_phone_places_empty_text
                            } else {
                                Res.string.location_phone_places_empty_view_only
                            },
                        ),
                    padding = padding,
                )
            } else {
                SectionedList(sections = placeSections(places.data), keyOf = { it.place.id }, padding = padding) { row ->
                    PlaceListRow(row, supporting = alertsText(row), onOpen = onOpen)
                }
            }
        }
    }
}

/** Where someone is now, then the others; with nobody anywhere all are under one title. */
@Composable
private fun placeSections(places: List<PlaceRow>): List<RowsSection<PlaceRow>> {
    val (used, others) = places.partition { it.hereNow.isNotEmpty() }
    val otherTitle = if (used.isEmpty()) Res.string.location_places_list_label else Res.string.location_phone_places_other_places
    return listOf(
        RowsSection("used", stringResource(Res.string.location_phone_places_someone_here), used),
        RowsSection("others", stringResource(otherTitle), others),
    )
}

/** What the member is told about at the place; how large it is while their alerts aren't known. */
@Composable
private fun alertsText(row: PlaceRow): String {
    val alerts = row.alerts ?: return aroundText(row.place.radiusMeters)
    return stringResource(
        when {
            alerts.arrive && alerts.leave -> Res.string.location_phone_places_alerts_both
            alerts.arrive -> Res.string.location_phone_places_alerts_arrive
            alerts.leave -> Res.string.location_phone_places_alerts_leave
            else -> Res.string.location_places_no_alerts
        },
    )
}

/** "150 m around". */
@Composable
internal fun aroundText(radiusMeters: Int): String = stringResource(Res.string.location_phone_places_around, radiusText(radiusMeters))

/** A place in a list or in what the dock found: its icon, its name over [supporting], whether connections may know about it, and who is there now. */
@Composable
private fun PlaceListRow(
    row: PlaceRow,
    supporting: String,
    onOpen: (placeId: String) -> Unit,
) {
    ScreenRow(
        title = row.place.name,
        supporting = supporting,
        lead = { LeadTile(row.place.icon.drawable) },
        trailing = {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (row.place.connectionsMayKnow == true) {
                    Icon(
                        icon = Res.drawable.ic_plug,
                        contentDescription = stringResource(Res.string.location_places_connections_badge),
                        size = NhaSpacing.space5,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
                if (row.hereNow.isEmpty()) RowArrow() else HereNowAvatars(row.hereNow)
            }
        },
        wrap = largeText,
        onClick = { onOpen(row.place.id) },
        modifier = Modifier.testTag("location-place-${row.place.id}"),
    )
}

@Composable
internal fun HereNowAvatars(members: List<Member>) {
    val inDock = LocalDesignSurface.current == DesignSurface.Dock
    AvatarStack(
        members = members.map { AvatarStackMember(it.displayName, memberColor(it.colour), it.avatarUrl) },
        // One fewer leaves a place's name the room for a whole word.
        max = if (largeText) 2 else 3,
        ring = if (inDock) NhaTheme.colors.popover else NhaTheme.colors.page,
    )
}

/** The dock's row: the field that finds, or with [searchText] the search's own, and the plus for those who may add. */
@Composable
private fun PlacesRow(
    failed: Boolean,
    searchText: TextFieldState?,
    find: FindText,
    onAdd: ((words: String) -> Unit)?,
    onRefresh: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    if (failed) {
        DockTryAgainRow(onClick = { scope.launch { onRefresh() } })
        return
    }
    val searching = searchText != null
    // One field for both, so the keyboard stays up as finding turns into adding.
    DockFieldRow(
        state = searchText ?: find.input,
        onFocus = find::reopen,
        placeholder =
            stringResource(
                when {
                    searching -> Res.string.location_places_search_field
                    onAdd != null -> Res.string.location_phone_places_find_or_add
                    else -> Res.string.location_phone_places_find
                },
            ),
        sendLabel = stringResource(Res.string.location_places_search_title),
        onSend = onAdd.takeUnless { searching },
        fullForm = onAdd?.takeUnless { searching }?.let { DockAction(stringResource(Res.string.location_places_search_title)) { it("") } },
        maxLength = PlaceLimits.SEARCH_MAX_LENGTH,
        focusOnOpen = searching,
    )
}

/** Over the field while the member types: the places of that name, then adding one ([onAdd]) when they may. */
@Composable
private fun foundPanel(
    find: FindText,
    places: List<PlaceRow>,
    onOpen: (placeId: String) -> Unit,
    onAdd: ((words: String) -> Unit)?,
): DockPanel {
    val text = find.text
    val found = places.filter { matchesSearch(it.place.name, text) }.take(FOUND_SHOWN)
    val title = stringResource(if (onAdd == null) Res.string.location_phone_places_find else Res.string.location_phone_places_find_or_add)
    return DockPanel(key = "places-found", title = title, onClose = find::close, keepsTyping = true) {
        val dock = LocalDockState.current
        found.forEach { row ->
            PlaceListRow(row, supporting = aroundText(row.place.radiusMeters), onOpen = { dock.closeThen { onOpen(it) } })
        }
        if (onAdd != null) {
            OptionRow(
                text = stringResource(Res.string.location_phone_places_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = closeThen { onAdd(text) },
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.location_phone_places_no_match))
        }
    }
}

/** "Which places may connections know about?": one opens its form with the tick on, those with the home icon first. */
@Composable
private fun tickPanel(
    places: List<PlaceRow>,
    onTick: (placeId: String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_places_connections_which)
    return DockPanel(key = "place-to-tick", title = title, onClose = onClose) {
        val dock = LocalDockState.current
        PanelTitle(title, supporting = stringResource(Res.string.location_places_connections_none_ticked))
        places.sortedByDescending { it.place.icon == PlaceIcon.Home }.forEach { row ->
            PlaceListRow(row, supporting = aroundText(row.place.radiusMeters), onOpen = { dock.closeThen { onTick(it) } })
        }
    }
}

/** How many matches show over the field, so "Add …" stays in sight. */
private const val FOUND_SHOWN = 5
