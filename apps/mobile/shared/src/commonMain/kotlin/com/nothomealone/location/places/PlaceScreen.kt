package com.nothomealone.location.places

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.LocationEditPlaceRoute
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.sharing.namesOf
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.FamilyMapDockRow
import com.nothomealone.location.ui.rememberFamilyMapAreaState
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.members.Member
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_maximize
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.location_phone_family_map_only_map
import com.nothomealone.resources.location_phone_places_delete
import com.nothomealone.resources.location_phone_places_delete_text
import com.nothomealone.resources.location_phone_places_edit
import com.nothomealone.resources.location_phone_places_getting
import com.nothomealone.resources.location_phone_places_no_maps_app
import com.nothomealone.resources.location_phone_places_not_loaded
import com.nothomealone.resources.location_phone_places_only_you
import com.nothomealone.resources.location_phone_places_open_in_maps
import com.nothomealone.resources.location_places_added
import com.nothomealone.resources.location_places_alerts_arrives
import com.nothomealone.resources.location_places_alerts_arrives_label
import com.nothomealone.resources.location_places_alerts_leaves
import com.nothomealone.resources.location_places_alerts_leaves_label
import com.nothomealone.resources.location_places_alerts_load_failed
import com.nothomealone.resources.location_places_alerts_nobody
import com.nothomealone.resources.location_places_alerts_on
import com.nothomealone.resources.location_places_alerts_save_failed
import com.nothomealone.resources.location_places_card_paused
import com.nothomealone.resources.location_places_card_tell_me_when
import com.nothomealone.resources.location_places_connections_added_not_ticked
import com.nothomealone.resources.location_places_connections_badge
import com.nothomealone.resources.location_places_connections_switch
import com.nothomealone.resources.location_places_delete_failed
import com.nothomealone.resources.location_places_delete_forbidden
import com.nothomealone.resources.location_places_delete_title
import com.nothomealone.resources.location_places_no_alerts
import com.nothomealone.resources.location_places_place_back
import com.nothomealone.resources.location_places_place_gone_body
import com.nothomealone.resources.location_places_place_gone_title
import com.nothomealone.resources.location_places_place_here_now
import com.nothomealone.resources.location_places_sheet_nobody_here
import com.nothomealone.resources.location_places_title
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.shell.LocalSignedInMember
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.ChoiceRow
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockGettingRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.RestingPanelLine
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * One place, also from an alert's link: [PlaceContent] wired to [viewModel]. One just [added] says once that the whole
 * family sees it, and opens on Tell me when, as nothing is on until the member picks it.
 */
@Composable
fun PlaceScreen(
    placeId: String,
    added: Boolean,
    notTicked: Boolean,
    navigator: ShellNavigator,
    viewModel: PlaceViewModel = koinViewModel(key = "location-place-$placeId") { parametersOf(placeId) },
    renderers: FamilyMapRenderers = koinInject(),
    maps: MapsLauncher = koinInject(),
    itemActionRouter: ItemActionRouter = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    val place = (uiState.place as? LoadState.Content)?.data?.place
    var saidAdded by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(place?.name) {
        if (!added || saidAdded || place == null) return@LaunchedEffect
        saidAdded = true
        snackbar.show(
            if (notTicked) {
                getString(Res.string.location_places_connections_added_not_ticked)
            } else {
                getString(Res.string.location_places_added, place.name)
            },
        )
    }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                PlaceNotice.Deleted -> navigator.back()
                is PlaceNotice.DeleteFailed -> launch { snackbar.show(getString(deleteFailedText(notice))) }
                PlaceNotice.AlertsFailed -> launch { snackbar.show(getString(Res.string.location_places_alerts_save_failed)) }
            }
        }
    }
    PlaceContent(
        uiState = uiState,
        map = map,
        canSetUpMap = actsAsAdmin(LocalSignedInMember.current),
        renderers = renderers,
        initialView = if (added) PanelView.Open else PanelView.Folded,
        snackbar = snackbar,
        offlineStatus = rememberOfflineStatus(uiState.place),
        itemActions = place?.let { rememberPlaceItemActions(it, navigator, snackbar, itemActionRouter) },
        actions =
            PlaceActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                // The list is often right behind, so it never opens over itself.
                onOpenPlaces = { if (!navigator.backTo(LocationPlacesRoute)) navigator.replace(LocationPlacesRoute) },
                onEdit = { navigator.push(LocationEditPlaceRoute(placeId)) },
                onOpenInMaps = {
                    if (place != null && !maps.openSpot(place.centre.latitude, place.centre.longitude, place.name)) {
                        scope.launch { snackbar.show(getString(Res.string.location_phone_places_no_maps_app)) }
                    }
                },
                onArrive = viewModel::onArrive,
                onLeave = viewModel::onLeave,
                onDelete = viewModel::onDelete,
                onDeleteConfirmed = viewModel::onDeleteConfirmed,
                onDeleteDismissed = viewModel::onDeleteDismissed,
            ),
    )
}

/** Why a delete was refused, as the snackbar says it. */
private fun deleteFailedText(notice: PlaceNotice.DeleteFailed) =
    if (notice.forbidden) Res.string.location_places_delete_forbidden else Res.string.location_places_delete_failed

/** The actions other modules offer on [place]: a place is the family's, never private. */
@Composable
private fun rememberPlaceItemActions(
    place: Place,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter,
): ItemActions =
    rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.LOCATION, place.id), place.name),
        private = false,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )

/** What the place's controls do: [PlaceScreen] wires them; tests pass only those they follow. */
internal class PlaceActions(
    val onBack: () -> Unit = {},
    /** "Try again" on the place or the alerts. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    /** The way on from a place that is gone. */
    val onOpenPlaces: () -> Unit = {},
    val onEdit: () -> Unit = {},
    val onOpenInMaps: () -> Unit = {},
    val onArrive: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onLeave: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onDelete: () -> Unit = {},
    val onDeleteConfirmed: () -> Unit = {},
    val onDeleteDismissed: () -> Unit = {},
)

/**
 * The place on a map that fills the screen, with the circle its alerts work in, and who is there in the header. The
 * resting panel says how many of the member's alerts are on, and open lets them pick whom they are told about. The wide
 * button is Edit the place, or Open in maps for someone who may only look; while the map couldn't load it is Try again.
 */
@Composable
internal fun PlaceContent(
    uiState: PlaceUiState,
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    renderers: FamilyMapRenderers,
    actions: PlaceActions,
    initialView: PanelView = PanelView.Folded,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    itemActions: ItemActions? = null,
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val details = (uiState.place as? LoadState.Content)?.data
    if (details == null) {
        PlaceUnavailable(uiState.place, actions.onBack, actions.onRefresh, actions.onOpenPlaces)
        return
    }
    val place = details.place
    var view by rememberSaveable { mutableStateOf(initialView) }
    var optionsOpen by rememberSaveable { mutableStateOf(false) }
    val area = rememberFamilyMapAreaState()
    ScreenLayout(
        title = place.name,
        status = offlineStatus ?: ScreenStatus(hereNowText(details.hereNow.map { it.member })),
        onBack = actions.onBack,
        fullScreen = true,
        dock = { dock ->
            Dock(
                state = dock,
                panel =
                    when {
                        uiState.askingToDelete || uiState.deleting -> {
                            questionPanel(
                                key = "delete-place",
                                title = stringResource(Res.string.location_places_delete_title, place.name),
                                text = stringResource(Res.string.location_phone_places_delete_text),
                                act = stringResource(Res.string.location_phone_places_delete),
                                onAct = actions.onDeleteConfirmed,
                                onClose = actions.onDeleteDismissed,
                                busy = uiState.deleting,
                            )
                        }

                        optionsOpen -> {
                            optionsPanel(
                                details = details,
                                actions = actions,
                                itemActions = itemActions,
                                onDelete = {
                                    // The options wait behind the question, whose cross returns to them.
                                    optionsOpen = true
                                    actions.onDelete()
                                },
                                onOnlyMap = { view = PanelView.OnlyMap },
                                onClose = { optionsOpen = false },
                            )
                        }

                        else -> {
                            null
                        }
                    },
                resting = alertsPanel(details, uiState.alerts, view, { view = it }, actions),
                snackbar = snackbar,
            ) {
                val onOptions = { optionsOpen = true }
                when {
                    area.failed(map) -> {
                        FamilyMapDockRow(map, area, canSetUpMap, actions.onRetryMap, onOptions)
                    }

                    details.mayEdit -> {
                        DockButtonRow(
                            text = stringResource(Res.string.location_phone_places_edit),
                            icon = Res.drawable.ic_pencil,
                            onClick = actions.onEdit,
                            onOptions = onOptions,
                            main = false,
                        )
                    }

                    else -> {
                        DockButtonRow(
                            text = stringResource(Res.string.location_phone_places_open_in_maps),
                            icon = Res.drawable.ic_map,
                            onClick = actions.onOpenInMaps,
                            onOptions = onOptions,
                            main = false,
                        )
                    }
                }
            }
        },
    ) { padding ->
        FamilyMapArea(map, canSetUpMap, renderers, state = area, messagePadding = padding) { spec, onLoadFailed ->
            FamilyMap(
                spec = spec,
                markers = emptyList(),
                places = listOf(ringOf(place.centre, place.radiusMeters, place.name, place.icon)),
                focus = ringFocus(place.centre, place.radiusMeters),
                onMarkerClick = {},
                onMapTap = { view = if (view == PanelView.OnlyMap) PanelView.Folded else PanelView.OnlyMap },
                contentPadding = padding,
                onLoadFailed = onLoadFailed,
                renderers = renderers,
                modifier = Modifier.fillMaxSize().testTag("location-place-map"),
            )
        }
    }
    itemActions?.OpenSheet()
}

/** A place alone on its map: its circle in ink, under its icon and [name]. */
@Composable
internal fun ringOf(
    centre: LatLng,
    radiusMeters: Int,
    name: String,
    icon: PlaceIcon,
): MapPlace = MapPlace("place", centre, radiusMeters.toDouble(), NhaTheme.colors.foreground, name, icon)

/** The whole circle, framed again as the place moves or its size changes. */
internal fun ringFocus(
    centre: LatLng,
    radiusMeters: Int,
): MapFocus = MapFocus.Area(centre, radiusMeters.toDouble(), key = "$centre $radiusMeters")

/** "Ola is here now", or "Nobody's here". */
@Composable
private fun hereNowText(here: List<Member>): String =
    if (here.isEmpty()) {
        stringResource(Res.string.location_places_sheet_nobody_here)
    } else {
        pluralStringResource(Res.plurals.location_places_place_here_now, here.size, namesOf(here))
    }

/** What else there is to do with the place. The delete asks over these options, so its cross returns to them. */
@Composable
private fun optionsPanel(
    details: PlaceDetails,
    actions: PlaceActions,
    itemActions: ItemActions?,
    onDelete: () -> Unit,
    onOnlyMap: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val place = details.place
    return DockPanel(key = "place-options", title = place.name, onClose = onClose) {
        PanelTitle(place.name, supporting = placeText(place))
        if (details.mayEdit) {
            OptionRow(
                text = stringResource(Res.string.location_phone_places_open_in_maps),
                icon = Res.drawable.ic_map,
                onClick = closeThen(actions.onOpenInMaps),
            )
        }
        itemActions?.menuItems.orEmpty().filter { it.enabled }.forEach { item ->
            OptionRow(text = stringResource(item.label), icon = item.icon, onClick = closeThen(item.onSelect))
        }
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_only_map),
            icon = Res.drawable.ic_maximize,
            onClick = closeThen(onOnlyMap),
        )
        if (details.mayDelete) {
            OptionRow(
                text = stringResource(Res.string.location_phone_places_delete),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen(onDelete),
                destructive = true,
            )
        }
    }
}

/** "150 m around", and that connections may know about it when a Parent ticked it. */
@Composable
private fun placeText(place: Place): String {
    val around = aroundText(place.radiusMeters)
    return if (place.connectionsMayKnow == true) {
        around + LINE_SEPARATOR + stringResource(Res.string.location_places_connections_badge)
    } else {
        around
    }
}

/** The member's own alerts for a place: folded, how many are on; open, whom they are about. */
@Composable
private fun alertsPanel(
    details: PlaceDetails,
    alerts: LoadState<List<AlertRow>>,
    view: PanelView,
    onViewChange: (PanelView) -> Unit,
    actions: PlaceActions,
): RestingPanel {
    val on = (alerts as? LoadState.Content)?.data?.sumOf { it.alertsOn }
    return RestingPanel(
        title = stringResource(Res.string.location_places_card_tell_me_when),
        view = view,
        onViewChange = onViewChange,
        supporting = stringResource(Res.string.location_phone_places_only_you),
        folded = {
            RestingPanelLine(
                title =
                    when (on) {
                        null -> stringResource(Res.string.location_places_card_tell_me_when)
                        0 -> stringResource(Res.string.location_places_no_alerts)
                        else -> pluralStringResource(Res.plurals.location_places_alerts_on, on, on)
                    },
                supporting = aroundText(details.place.radiusMeters),
                lead = { LeadTile(if (on == null || on == 0) Res.drawable.ic_bell else Res.drawable.ic_bell_ring) },
                onClick = { onViewChange(PanelView.Open) },
                modifier = Modifier.testTag("location-place-line"),
            )
        },
        open = {
            // Not in the folded line, which has no room for it whole.
            if (details.place.connectionsMayKnow == true) {
                NoteRow(stringResource(Res.string.location_places_connections_switch), Res.drawable.ic_plug)
            }
            TellMeWhen(alerts, details.place.name, actions)
        },
    )
}

@Composable
private fun TellMeWhen(
    alerts: LoadState<List<AlertRow>>,
    placeName: String,
    actions: PlaceActions,
) {
    val scope = rememberCoroutineScope()
    when (alerts) {
        LoadState.Loading -> {
            PartLoading()
        }

        is LoadState.Error -> {
            PanelText(stringResource(Res.string.location_places_alerts_load_failed))
            OptionRow(
                text = stringResource(Res.string.mobile_states_try_again),
                icon = Res.drawable.ic_refresh_cw,
                onClick = { scope.launch { actions.onRefresh() } },
            )
        }

        is LoadState.Content -> {
            if (alerts.data.isEmpty()) PanelText(stringResource(Res.string.location_places_alerts_nobody))
            alerts.data.forEach { PersonAlerts(it, placeName, actions) }
        }
    }
}

/**
 * One person with an Arrives and a Leaves chip. While they don't share with the member it says so, and the chips still
 * work, as the alert is kept for when they share again.
 */
@Composable
private fun PersonAlerts(
    row: AlertRow,
    placeName: String,
    actions: PlaceActions,
) {
    val member = row.member
    val name = member.displayName
    val arrives = stringResource(Res.string.location_places_alerts_arrives_label, name, placeName)
    val leaves = stringResource(Res.string.location_places_alerts_leaves_label, name, placeName)
    ChoiceRow(
        title = name,
        supporting = if (row.sharesWithYou) null else stringResource(Res.string.location_places_card_paused),
        // The title already says the name.
        lead = { Box(modifier = Modifier.clearAndSetSemantics {}) { MemberAvatar(member, AvatarSize.Sm) } },
        modifier = Modifier.testTag("location-alert-${member.id}"),
    ) {
        ChoiceChip(
            text = stringResource(Res.string.location_places_alerts_arrives),
            selected = row.onArrive,
            onSelectedChange = { actions.onArrive(member.id, it) },
            modifier = Modifier.semantics { contentDescription = arrives }.testTag("location-alert-${member.id}-arrive"),
        )
        ChoiceChip(
            text = stringResource(Res.string.location_places_alerts_leaves),
            selected = row.onLeave,
            onSelectedChange = { actions.onLeave(member.id, it) },
            modifier = Modifier.semantics { contentDescription = leaves }.testTag("location-alert-${member.id}-leave"),
        )
    }
}

/** A place that isn't there to show: it loads, it couldn't, or it is gone, deleted or never there. */
@Composable
internal fun PlaceUnavailable(
    state: LoadState<*>,
    onBack: () -> Unit,
    onRefresh: suspend () -> Unit,
    onOpenPlaces: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    ScreenLayout(
        title = stringResource(Res.string.location_places_title),
        status =
            when (state) {
                LoadState.Loading -> gettingStatus(Res.string.location_phone_places_getting)
                is LoadState.Error -> couldNotLoadStatus()
                is LoadState.Content -> null
            },
        onBack = onBack,
        dock = { dock ->
            Dock(dock) {
                when (state) {
                    LoadState.Loading -> {
                        DockGettingRow(Res.string.location_phone_places_getting)
                    }

                    is LoadState.Error -> {
                        DockTryAgainRow(onClick = { scope.launch { onRefresh() } })
                    }

                    is LoadState.Content -> {
                        DockButtonRow(
                            text = stringResource(Res.string.location_places_place_back),
                            icon = Res.drawable.ic_map_pin,
                            onClick = onOpenPlaces,
                            main = false,
                        )
                    }
                }
            }
        },
    ) { padding ->
        when (state) {
            LoadState.Loading -> {
                ScreenLoading(padding)
            }

            is LoadState.Error -> {
                ScreenMessage(
                    icon = Res.drawable.ic_map_pin,
                    title = stringResource(Res.string.location_phone_places_not_loaded),
                    text = stringResource(loadErrorReason(state.cause)),
                    padding = padding,
                )
            }

            is LoadState.Content -> {
                ScreenMessage(
                    icon = Res.drawable.ic_map_pin_off,
                    title = stringResource(Res.string.location_places_place_gone_title),
                    text = stringResource(Res.string.location_places_place_gone_body),
                    padding = padding,
                )
            }
        }
    }
}
