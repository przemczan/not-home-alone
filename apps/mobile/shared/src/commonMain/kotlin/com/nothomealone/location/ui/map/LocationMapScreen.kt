package com.nothomealone.location.ui.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationHistoryRoute
import com.nothomealone.location.LocationMemberRoute
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.LocationRemindersRoute
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.LocationTurnOnRoute
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInNotices
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.connections.ConnectionsActions
import com.nothomealone.location.connections.ConnectionsChoiceViewModel
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.places.LINE_SEPARATOR
import com.nothomealone.location.reminders.RemindersNotices
import com.nothomealone.location.reminders.RemindersViewModel
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.SharingMayStopViewModel
import com.nothomealone.location.setup.mayStopTitle
import com.nothomealone.location.sharing.LocationSharingActions
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.sharing.OwnSwitch
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.FamilyMapAreaState
import com.nothomealone.location.ui.FamilyMapDockRow
import com.nothomealone.location.ui.rememberFamilyMapAreaState
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_locate_fixed
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_maximize
import com.nothomealone.resources.ic_play
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_check_in_offline
import com.nothomealone.resources.location_check_in_open
import com.nothomealone.resources.location_location_switch_off
import com.nothomealone.resources.location_map_controls_show_everyone
import com.nothomealone.resources.location_map_empty_share
import com.nothomealone.resources.location_name
import com.nothomealone.resources.location_phone_family_map_not_sharing
import com.nothomealone.resources.location_phone_family_map_on_map_of
import com.nothomealone.resources.location_phone_family_map_parents_see
import com.nothomealone.resources.location_phone_family_map_see_what_to_fix
import com.nothomealone.resources.location_phone_family_map_share_again
import com.nothomealone.resources.location_phone_family_map_sharing_with
import com.nothomealone.resources.location_phone_family_map_show_where_iam
import com.nothomealone.resources.location_phone_may_stop_location_off_hint
import com.nothomealone.resources.location_phone_may_stop_location_off_title
import com.nothomealone.resources.location_phone_reminders_turn_on_location
import com.nothomealone.resources.location_phone_your_location_allow_on_this_phone
import com.nothomealone.resources.location_phone_your_location_not_sending
import com.nothomealone.resources.location_phone_your_location_on_nobody
import com.nothomealone.resources.location_phone_your_location_paused_until
import com.nothomealone.resources.location_states_paused_until
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.shell.LocalSignedInMember
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.clockTime
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Location's root (docs/mobile-app/design/new-design.html, Location): [LocationMapContent] wired to its view models.
 * While it is in view the map's members are watched ([LocationMapViewModel.mapShown]). A person opens their own
 * screen, and a long-press on the map a new place at that spot. With [yourLocationOpen], Your location is open from the
 * start, as its link asks.
 */
@Composable
fun LocationMapScreen(
    navigator: ShellNavigator,
    yourLocationOpen: Boolean = false,
    viewModel: LocationMapViewModel = koinViewModel(key = "location-map"),
    checkInViewModel: CheckInViewModel = koinViewModel(key = "location-check-in"),
    sharingViewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    mayStopViewModel: SharingMayStopViewModel = koinViewModel(key = "location-may-stop"),
    remindersViewModel: RemindersViewModel = koinViewModel(key = "location-map-reminders"),
    connectionsViewModel: ConnectionsChoiceViewModel = koinViewModel(key = "location-connections"),
    turnOnViewModel: TurnOnViewModel = koinViewModel(key = "location-turn-on"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val sharing by sharingViewModel.uiState.collectAsStateWithLifecycle()
    val checkIn by checkInViewModel.uiState.collectAsStateWithLifecycle()
    val missing by mayStopViewModel.missing.collectAsStateWithLifecycle()
    val locationOff by mayStopViewModel.locationOff.collectAsStateWithLifecycle()
    val reminders by remindersViewModel.uiState.collectAsStateWithLifecycle()
    val locationAllowed by mayStopViewModel.locationAllowed.collectAsStateWithLifecycle()
    val connections by connectionsViewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    val panels = rememberMapPanels(initial = if (yourLocationOpen) MapPanel.YourLocation else null)
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    WatchWhileShown(viewModel)
    // Each time, also back from the permission steps: the view model outlives the map behind them.
    LifecycleResumeEffect(mayStopViewModel) {
        mayStopViewModel.recheck()
        onPauseOrDispose {}
    }
    // What connections are told now is read again each minute while it shows.
    val showsWhatIsTold = panels.open == MapPanel.ConnectionsKnow
    LaunchedEffect(showsWhatIsTold, now) { if (showsWhatIsTold) connectionsViewModel.readAgain() }
    val turnOn = mapTurnOn(navigator, panels, sharing, turnOnViewModel)
    val panelsUiState =
        MapPanelsUiState(
            sharing,
            missing,
            mayStopViewModel.backgroundOption,
            checkIn,
            locationOff,
            reminders,
            mayStopViewModel.words,
            connections,
            locationAllowed,
        )
    val switch = panelsUiState.ownSwitch
    LocationMapContent(
        uiState = uiState,
        map = map,
        panelsUiState = panelsUiState,
        turnOnPanel = turnOn.panel,
        canSetUpMap = actsAsAdmin(LocalSignedInMember.current),
        now = now,
        renderers = renderers,
        snackbar = snackbar,
        panels = panels,
        offlineStatus = rememberOfflineStatus(uiState.members),
        actions =
            LocationMapActions(
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onOpenMember = { navigator.push(LocationMemberRoute(it)) },
                onOpenHistory = { navigator.push(LocationHistoryRoute(it)) },
                onOpenPlaces = { navigator.push(LocationPlacesRoute) },
                onOpenReminders = { navigator.push(LocationRemindersRoute) },
                onCheckIn = checkInViewModel::onOpen.takeIf { checkIn.canCheckIn == true },
                onNewPlaceAt = { at -> navigator.push(LocationNewPlaceRoute(latitude = at.latitude, longitude = at.longitude)) },
                onFix = { setting ->
                    mayStopViewModel.onFix(setting, openSteps = { navigator.push(LocationSetupRoute(everyUse = switch != null)) })
                },
                onAllowLocation = { navigator.push(LocationTurnOnRoute(TurnOnFor.Switch)) },
                sharing =
                    LocationSharingActions(
                        onRetry = { scope.launch { sharingViewModel.refresh() } },
                        onShareWith = sharingViewModel::onShareWith,
                        onCheckInRecipients = sharingViewModel::onCheckInRecipients,
                        onPause = sharingViewModel::onPause,
                        onTurnOn = sharingViewModel::onTurnOn,
                        onTurnOff = sharingViewModel::onStop,
                        onShareForAWhile = sharingViewModel::onShareForAWhile,
                        onStopSharingForAWhile = sharingViewModel::onStopSharingForAWhile,
                        onAskToTurnOn = turnOn.ask,
                        onUseOwnLocation = remindersViewModel::onUseOwnLocation,
                    ),
                checkIn = CheckInActions(checkInViewModel),
                connections =
                    ConnectionsActions(
                        onRetry = { scope.launch { connectionsViewModel.refresh() } },
                        onChange = connectionsViewModel::onChange,
                        onOffer = { navigator.push(LocationSetupRoute(connections = true, offer = true)) },
                        onOpenSteps = { navigator.push(LocationSetupRoute(connections = true)) },
                        onOpenLocationSettings = { mayStopViewModel.onFix(MissingSetting.LocationOff, openSteps = {}) },
                    ),
            ),
    )
    SharingNotices(
        navigator,
        panels,
        snackbar,
        sharingViewModel,
        stillUsedFor = stillUsedFor(reminders, connections),
        mayUndoStop = switch?.mayTurnOn != false,
        onAskToTurnOn = turnOn.ask,
    )
    ConnectionsNotices(connections, panels, snackbar, connectionsViewModel, hasSwitch = switch != null)
    RemindersNotices(navigator, remindersViewModel, snackbar)
    CheckInNotices(
        viewModel = checkInViewModel,
        snackbar = snackbar,
        onSent = { if (panels.open == MapPanel.CheckIn) panels.close() },
        onAskToTurnOn = turnOn.ask,
        askingToTurnOn = turnOn.panel != null,
        // The step that asked took the map away, and a check-in's panel isn't kept meanwhile.
        onBack = { panels.show(MapPanel.CheckIn) },
    )
}

/** Keeps the members a map draws live for as long as it is in view. */
@Composable
internal fun WatchWhileShown(viewModel: LocationMapViewModel) {
    LifecycleResumeEffect(viewModel) {
        viewModel.mapShown()
        onPauseOrDispose { viewModel.mapHidden() }
    }
}

/** What the family map's controls do: [LocationMapScreen] wires them; tests pass only those they follow. */
internal class LocationMapActions(
    /** "Try again" on the list. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onOpenMember: (memberId: String) -> Unit = {},
    val onOpenHistory: (memberId: String) -> Unit = {},
    val onOpenPlaces: () -> Unit = {},
    val onOpenReminders: () -> Unit = {},
    /** The check-in opens, and starts afresh; null for a member without edit. */
    val onCheckIn: (() -> Unit)? = null,
    /** A long-press on the map, for a member with edit: a new place at that spot. */
    val onNewPlaceAt: (LatLng) -> Unit = {},
    /** Fix on what the phone lacks for sharing in the background. */
    val onFix: (MissingSetting) -> Unit = {},
    /** The step that lets the app use this phone's location, which is on for the member already. */
    val onAllowLocation: () -> Unit = {},
    val sharing: LocationSharingActions = LocationSharingActions(),
    val checkIn: CheckInActions = CheckInActions(),
    val connections: ConnectionsActions = ConnectionsActions(),
)

/**
 * The family map filling the screen, with the family in the dock's resting panel, from [initialView] on: folded it is a
 * line of people, open a list. A tap on the map leaves only the map, and another brings the panel back. A tap on a
 * person opens them, on a marker several share the panel, and on the member's own dot Your location.
 *
 * The header says whether the member shares, that it may stop, and that the phone's location is off, with the way to turn
 * it on as the next step. The wide button is Check in, or the way back to
 * sharing while it is paused or off; for someone who may only look it is Show everyone. While the map or the list
 * couldn't load it is Try again. The options, the member's own sharing and the check-in open from the dock as [panels],
 * with [turnOnPanel] in their place while it asks.
 */
@Composable
internal fun LocationMapContent(
    uiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    panelsUiState: MapPanelsUiState,
    canSetUpMap: Boolean,
    now: Instant,
    renderers: FamilyMapRenderers,
    actions: LocationMapActions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    initialView: PanelView = PanelView.Folded,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    panels: MapPanels = rememberMapPanels(),
    turnOnPanel: DockPanel? = null,
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val yourSharing = (panelsUiState.sharing.sharing as? LoadState.Content)?.data
    val mayStop = panelsUiState.missing.isNotEmpty()
    var view by rememberSaveable { mutableStateOf(initialView) }
    val camera = remember { FamilyCamera() }
    val yourSpot = rememberLastKnown(uiState.yourDot?.position)
    val area = rememberFamilyMapAreaState()
    val switch = panelsUiState.ownSwitch
    val panel = familyPanel(uiState.members, view, onViewChange = { view = it }, now, timeZone, onOpen = actions.onOpenMember)
    val youId = uiState.you?.member?.id
    // Once all is fixed there is nothing to come back to.
    LaunchedEffect(mayStop) { if (!mayStop && panels.open == MapPanel.MayStop) panels.close() }
    ScreenLayout(
        title = stringResource(Res.string.location_name),
        status = offlineStatus ?: mapStatus(uiState, yourSharing, panelsUiState, now, timeZone),
        fullScreen = true,
        dock = { dock ->
            // Also behind the question, so what was picked in it is still there after "Not now".
            val mapsPanel =
                openPanel(
                    panels = panels,
                    uiState = panelsUiState,
                    placeCount = uiState.places.size,
                    timeZone = timeZone,
                    actions = actions,
                    offline = offlineStatus != null,
                    onShowEveryone = camera::showEveryone,
                    onOnlyMap = { view = PanelView.OnlyMap },
                )
            MainScreenDock(
                state = dock,
                panel = turnOnPanel ?: mapsPanel,
                resting = panel,
                nextStep =
                    when {
                        panelsUiState.locationOff -> {
                            DockNextStep(
                                stringResource(Res.string.location_phone_may_stop_location_off_hint),
                                Res.drawable.ic_map_pin_off,
                                onClick = { actions.onFix(MissingSetting.LocationOff) },
                            )
                        }

                        switch?.notAllowed == true -> {
                            DockNextStep(
                                stringResource(Res.string.location_phone_your_location_allow_on_this_phone),
                                Res.drawable.ic_map_pin,
                                onClick = actions.onAllowLocation,
                            )
                        }

                        mayStop -> {
                            DockNextStep(
                                stringResource(Res.string.location_phone_family_map_see_what_to_fix),
                                Res.drawable.ic_triangle_alert,
                                onClick = { panels.show(MapPanel.MayStop) },
                            )
                        }

                        view == PanelView.Folded && camera.showsYou -> {
                            DockNextStep(
                                stringResource(Res.string.location_map_controls_show_everyone),
                                Res.drawable.ic_maximize,
                                camera::showEveryone,
                            )
                        }

                        else -> {
                            null
                        }
                    },
                snackbar = snackbar,
            ) {
                MapRow(
                    uiState = uiState,
                    map = map,
                    area = area,
                    canSetUpMap = canSetUpMap,
                    yourSharing = yourSharing,
                    switch = switch,
                    mainActionKnown = mainActionKnown(panelsUiState, actions),
                    camera = camera,
                    actions = actions,
                    panels = panels,
                    offline = offlineStatus != null,
                )
            }
        },
    ) { padding ->
        FamilyMapArea(
            map = map,
            canSetUpMap = canSetUpMap,
            renderers = renderers,
            state = area,
            messagePadding = padding,
        ) { spec, onLoadFailed ->
            MembersMap(
                spec = spec,
                uiState = uiState,
                now = now,
                renderers = renderers,
                focus = camera.focus(yourSpot),
                covered = padding,
                onLoadFailed = onLoadFailed,
                onMarkerClick = { id ->
                    when {
                        id == youId -> panels.show(MapPanel.YourLocation)
                        uiState.member(id) == null -> view = PanelView.Open
                        else -> actions.onOpenMember(id)
                    }
                },
                onMapTap = { view = if (view == PanelView.OnlyMap) PanelView.Folded else PanelView.OnlyMap },
                onLongPress = actions.onNewPlaceAt.takeIf { uiState.canEdit },
            )
        }
    }
}

/** Whether what the wide button does is known: a member who paused or turned off sharing shares again, else they may check in or not. */
private fun mainActionKnown(
    panelsUiState: MapPanelsUiState,
    actions: LocationMapActions,
): Boolean {
    val sharing = panelsUiState.sharing.sharing
    if (sharing == LoadState.Loading) return false
    val stopped = (sharing as? LoadState.Content)?.data?.let { it.canEdit && it.mode in StoppedModes } == true
    return stopped || actions.onCheckIn != null || panelsUiState.checkIn.canCheckIn != null
}

private val StoppedModes = setOf(YourLocationMode.Paused, YourLocationMode.Off)

/** The dock's row of the family map: options, the one wide button, and Show where I am. Checking in waits while [offline]. */
@Composable
private fun MapRow(
    uiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    area: FamilyMapAreaState,
    canSetUpMap: Boolean,
    yourSharing: YourSharing?,
    switch: OwnSwitch?,
    /** Whether the member shares and may check in is known; until then the row is a greyed Check in. */
    mainActionKnown: Boolean,
    camera: FamilyCamera,
    actions: LocationMapActions,
    panels: MapPanels,
    offline: Boolean,
) {
    val onOptions = { panels.show(MapPanel.YourLocation) }
    val membersFailed = uiState.members is LoadState.Error
    if (area.failed(map) || membersFailed) {
        FamilyMapDockRow(
            map = map,
            state = area,
            canSetUpMap = canSetUpMap && area.drawFailed,
            onRetry = {
                actions.onRetryMap()
                if (membersFailed) actions.onRefresh()
            },
            onOptions = onOptions,
        )
        return
    }
    if (!mainActionKnown) {
        DockButtonRow(
            text = stringResource(Res.string.location_check_in_open),
            onClick = {},
            icon = Res.drawable.ic_map_pin_check,
            enabled = false,
            onOptions = onOptions,
        )
        return
    }
    val showYou = stringResource(Res.string.location_phone_family_map_show_where_iam)
    val mode = yourSharing?.takeIf { it.canEdit }?.mode
    val onCheckIn = actions.onCheckIn
    val waits = offline && onCheckIn != null && mode != YourLocationMode.Paused && mode != YourLocationMode.Off
    val (text, icon, onClick) =
        when {
            switch != null && switch.mode != YourLocationMode.On && switch.mayTurnOn -> {
                Triple(Res.string.location_phone_reminders_turn_on_location, Res.drawable.ic_map_pin, actions.sharing.onTurnOn)
            }

            // A shared device can't turn it on, and checking in needs it.
            switch != null && switch.mode != YourLocationMode.On -> {
                Triple(Res.string.location_map_controls_show_everyone, Res.drawable.ic_maximize, camera::showEveryone)
            }

            mode == YourLocationMode.Paused -> {
                Triple(Res.string.location_phone_family_map_share_again, Res.drawable.ic_play, actions.sharing.onTurnOn)
            }

            mode == YourLocationMode.Off -> {
                Triple(Res.string.location_map_empty_share, Res.drawable.ic_map_pin, actions.sharing.onTurnOn)
            }

            onCheckIn != null -> {
                Triple(
                    if (waits) Res.string.location_check_in_offline else Res.string.location_check_in_open,
                    Res.drawable.ic_map_pin_check,
                ) {
                    onCheckIn()
                    panels.show(MapPanel.CheckIn)
                }
            }

            else -> {
                Triple(Res.string.location_map_controls_show_everyone, Res.drawable.ic_maximize, camera::showEveryone)
            }
        }
    DockButtonRow(
        text = stringResource(text),
        onClick = onClick,
        icon = icon,
        enabled = !waits,
        onOptions = onOptions,
        secondary = uiState.yourDot?.let { DockAction(showYou, Res.drawable.ic_locate_fixed, onClick = camera::showYou) },
        main = text != Res.string.location_map_controls_show_everyone,
    )
}

/**
 * The header's line: that the phone's location is off, that sharing may stop or the family couldn't load, else whether the member shares and with how many;
 * for someone who only looks, how many are on the map.
 */
@Composable
private fun mapStatus(
    uiState: LocationMapUiState,
    yourSharing: YourSharing?,
    panelsUiState: MapPanelsUiState,
    now: Instant,
    timeZone: TimeZone,
): ScreenStatus? {
    val members = uiState.members
    val pausedUntil = yourSharing?.pausedUntil
    val switch = panelsUiState.ownSwitch
    return when {
        panelsUiState.locationOff -> {
            ScreenStatus(stringResource(Res.string.location_phone_may_stop_location_off_title), StatusDot.Warning)
        }

        switch?.notAllowed == true -> {
            ScreenStatus(stringResource(Res.string.location_phone_your_location_not_sending), StatusDot.Warning)
        }

        panelsUiState.missing.isNotEmpty() -> {
            ScreenStatus(stringResource(mayStopTitle(everyUse = switch != null)), StatusDot.Warning)
        }

        members is LoadState.Error -> {
            couldNotLoadStatus()
        }

        members is LoadState.Content && members.staleError != null -> {
            couldNotLoadStatus(asOf = clockTime(members.loadedAt, timeZone))
        }

        yourSharing == null || !yourSharing.canEdit -> {
            (members as? LoadState.Content)?.data?.takeUnless { it.isEmpty }?.let { ScreenStatus(onMapText(it)) }
        }

        switch?.mode == YourLocationMode.Off -> {
            ScreenStatus(stringResource(Res.string.location_location_switch_off))
        }

        switch != null && pausedUntil != null -> {
            ScreenStatus(stringResource(Res.string.location_phone_your_location_paused_until, untilText(pausedUntil, now, timeZone)))
        }

        switch?.onWithNobody == true -> {
            ScreenStatus(stringResource(Res.string.location_phone_your_location_on_nobody))
        }

        yourSharing.stopped -> {
            ScreenStatus(notShownText(stringResource(Res.string.location_phone_family_map_not_sharing), panelsUiState))
        }

        pausedUntil != null -> {
            val paused = stringResource(Res.string.location_states_paused_until, untilText(pausedUntil, now, timeZone))
            ScreenStatus(notShownText(paused, panelsUiState))
        }

        yourSharing.childWithoutControl -> {
            ScreenStatus(stringResource(Res.string.location_phone_family_map_parents_see), StatusDot.Live)
        }

        yourSharing.seeing.isEmpty() -> {
            ScreenStatus(stringResource(Res.string.location_your_location_nobody_sees))
        }

        else -> {
            val count = yourSharing.seeing.size
            ScreenStatus(pluralStringResource(Res.plurals.location_phone_family_map_sharing_with, count, count), StatusDot.Live)
        }
    }
}

/** [state], paused or not sharing, with what the phone still sends for while it does. */
@Composable
private fun notShownText(
    state: String,
    panelsUiState: MapPanelsUiState,
): String {
    val stillUsed = stillUsedFor(panelsUiState.reminders, panelsUiState.connections) ?: return state
    return state + LINE_SEPARATOR + stringResource(stillUsed.status)
}

/** "9 of 12 on the map". */
@Composable
internal fun onMapText(members: MapMembers): String =
    stringResource(
        Res.string.location_phone_family_map_on_map_of,
        members.onMap.size.toString(),
        (members.sharing.size + members.notOnMap.size).toString(),
    )
