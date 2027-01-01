package com.nothomealone.location.ui.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationHistoryRoute
import com.nothomealone.location.LocationMemberRoute
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationPlaceRoute
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.places.drawable
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.FamilyMapDockRow
import com.nothomealone.location.ui.agoText
import com.nothomealone.location.ui.memberLine
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.location.ui.rememberFamilyMapAreaState
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.location.ui.shortAgoText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_crosshair
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_plus
import com.nothomealone.resources.ic_maximize
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.location_locate_action
import com.nothomealone.resources.location_locate_again
import com.nothomealone.resources.location_locate_failed
import com.nothomealone.resources.location_locate_no_answer_note
import com.nothomealone.resources.location_locate_no_phone
import com.nothomealone.resources.location_locate_too_soon
import com.nothomealone.resources.location_map_card_ago_and_time
import com.nothomealone.resources.location_map_card_alert_arrive
import com.nothomealone.resources.location_map_card_alert_both
import com.nothomealone.resources.location_map_card_alert_leave
import com.nothomealone.resources.location_map_card_alert_none
import com.nothomealone.resources.location_map_card_last_seen_at
import com.nothomealone.resources.location_map_card_last_seen_near
import com.nothomealone.resources.location_map_card_off_alert_body
import com.nothomealone.resources.location_map_card_open_history
import com.nothomealone.resources.location_map_controls_show_everyone
import com.nothomealone.resources.location_name
import com.nothomealone.resources.location_phone_family_map_accuracy
import com.nothomealone.resources.location_phone_family_map_back_when_sharing
import com.nothomealone.resources.location_phone_family_map_battery
import com.nothomealone.resources.location_phone_family_map_history_of
import com.nothomealone.resources.location_phone_family_map_locating
import com.nothomealone.resources.location_phone_family_map_message
import com.nothomealone.resources.location_phone_family_map_no_answer
import com.nothomealone.resources.location_phone_family_map_only_map
import com.nothomealone.resources.location_phone_family_map_place_alerts
import com.nothomealone.resources.location_phone_family_map_places_and_alerts
import com.nothomealone.resources.location_phone_family_map_save_as_place
import com.nothomealone.resources.location_phone_family_map_time_and_battery
import com.nothomealone.resources.location_phone_family_map_updated
import com.nothomealone.resources.location_places_metres
import com.nothomealone.resources.location_states_battery_percent
import com.nothomealone.resources.location_states_unnamed_place
import com.nothomealone.shell.LocalSignedInMember
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.membermessage.memberMessageAction
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Fact
import com.nothomealone.ui.components.FactRow
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.RestingPanelLine
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.math.roundToInt
import kotlin.time.Clock
import kotlin.time.Instant

/** One person on the map, pushed from the family map: [LocationMemberContent] wired to a view model of its own. */
@Composable
fun LocationMemberScreen(
    memberId: String,
    navigator: ShellNavigator,
    viewModel: LocationMapViewModel = koinViewModel(key = "location-member-map"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val snackbar = rememberSnackbarHostState()
    val name =
        uiState
            .member(memberId)
            ?.member
            ?.displayName
            .orEmpty()
    WatchWhileShown(viewModel)
    LocationMemberContent(
        memberId = memberId,
        uiState = uiState,
        map = map,
        canSetUpMap = actsAsAdmin(LocalSignedInMember.current),
        now = now,
        renderers = renderers,
        snackbar = snackbar,
        offlineStatus = rememberOfflineStatus(uiState.members),
        actions =
            LocationMemberActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onLocate = { viewModel.locate(memberId) },
                onOpenHistory = { navigator.push(LocationHistoryRoute(memberId)) },
                onMessage = memberMessageAction(memberId, name, navigator, snackbar),
                onOpenPlaces = { navigator.push(LocationPlacesRoute) },
                onOpenPlace = { navigator.push(LocationPlaceRoute(it)) },
                onOpenMember = { navigator.replace(LocationMemberRoute(it)) },
                onNewPlaceAt = { at -> navigator.push(LocationNewPlaceRoute(latitude = at.latitude, longitude = at.longitude)) },
            ),
    )
}

/** What the person's screen does: [LocationMemberScreen] wires it; tests pass only what they follow. */
internal class LocationMemberActions(
    val onBack: () -> Unit = {},
    /** "Try again" on who is on the map. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onLocate: () -> Unit = {},
    val onOpenHistory: () -> Unit = {},
    /** Writes to them; null while no module offers it. */
    val onMessage: (() -> Unit)? = null,
    val onOpenPlaces: () -> Unit = {},
    val onOpenPlace: (placeId: String) -> Unit = {},
    /** Another person's marker: their screen takes this one's place. */
    val onOpenMember: (memberId: String) -> Unit = {},
    val onNewPlaceAt: (LatLng) -> Unit = {},
)

/**
 * [memberId] on the map, which keeps to them: where they are and how old that is in the header and in the resting
 * panel, whose details add their battery, the accuracy and the member's alerts for the place they are at, or a way to
 * save the spot as one. Locate now asks their phone, and a snackbar says why it didn't answer. For someone whose phone
 * went off the wide button is their history, and for someone who doesn't share a message to them, or the way back to
 * everyone while no module offers one. While the map or who is on it couldn't load it is Try again.
 */
@Composable
internal fun LocationMemberContent(
    memberId: String,
    uiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    now: Instant,
    renderers: FamilyMapRenderers,
    actions: LocationMemberActions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    initialView: PanelView = PanelView.Folded,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val onMap = uiState.member(memberId)
    val step = uiState.locates[memberId]?.step
    var view by rememberSaveable { mutableStateOf(initialView) }
    var optionsOpen by rememberSaveable { mutableStateOf(false) }
    val area = rememberFamilyMapAreaState()
    val name = onMap?.member?.displayName
    val shownAt = rememberLastKnown(onMap?.takeIf { it.onMap }?.latest?.position)
    LocateNotices(step, name, snackbar)
    // They stopped sharing with the member altogether, so there is nothing to show.
    val gone = uiState.members is LoadState.Content && onMap == null
    val membersFailed = uiState.members is LoadState.Error
    LaunchedEffect(gone) { if (gone) actions.onBack() }
    ScreenLayout(
        title = name ?: stringResource(Res.string.location_name),
        status =
            offlineStatus ?: if (membersFailed) couldNotLoadStatus() else onMap?.let { memberStatus(it, step, now, timeZone) },
        onBack = actions.onBack,
        fullScreen = true,
        dock = { dock ->
            Dock(
                state = dock,
                panel =
                    if (optionsOpen) {
                        memberOptionsPanel(
                            name = name,
                            actions = actions,
                            onClose = { optionsOpen = false },
                            onOnlyMap = { view = PanelView.OnlyMap },
                        )
                    } else {
                        null
                    },
                resting = onMap?.let { memberPanel(it, uiState, view, { view = it }, now, timeZone, actions) },
                snackbar = snackbar,
            ) {
                if (area.failed(map) || membersFailed) {
                    FamilyMapDockRow(
                        map = map,
                        state = area,
                        canSetUpMap = canSetUpMap && area.drawFailed,
                        onRetry = {
                            actions.onRetryMap()
                            if (membersFailed) actions.onRefresh()
                        },
                        onOptions = { optionsOpen = true },
                    )
                } else {
                    MemberRow(onMap, step, actions, onOptions = { optionsOpen = true })
                }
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
                // Keyed by the person, so the camera follows who is shown, never their moves.
                focus = shownAt?.let { MapFocus.On(it, key = memberId) } ?: MapFocus.Everything(),
                covered = padding,
                onLoadFailed = onLoadFailed,
                onMarkerClick = { id ->
                    when {
                        id == memberId -> view = PanelView.Open
                        uiState.member(id) != null -> actions.onOpenMember(id)
                    }
                },
                onMapTap = { view = if (view == PanelView.OnlyMap) PanelView.Folded else PanelView.OnlyMap },
                onLongPress = actions.onNewPlaceAt.takeIf { uiState.canEdit },
                selectedMemberId = memberId,
            )
        }
    }
}

/** Says on [snackbar] why "Locate now" for [name] brought nothing: once, and not again on coming back to the screen. */
@Composable
internal fun LocateNotices(
    step: LocateStep?,
    name: String?,
    snackbar: SnackbarHostState,
) {
    var said by rememberSaveable { mutableStateOf<LocateStep?>(null) }
    LaunchedEffect(step, name == null) {
        if (name == null || step == said) return@LaunchedEffect
        said = step
        step?.let { locateMessage(it, name) }?.let { snackbar.show(it) }
    }
}

/** Why "Locate now" brought nothing, once it is known; null while the phone is asked. */
private suspend fun locateMessage(
    step: LocateStep,
    name: String,
): String? =
    when (step) {
        LocateStep.Locating -> null
        LocateStep.NoAnswer -> getString(Res.string.location_phone_family_map_no_answer, name)
        LocateStep.NoPhone -> getString(Res.string.location_locate_no_phone, name)
        LocateStep.TooSoon -> getString(Res.string.location_locate_too_soon)
        LocateStep.Failed -> getString(Res.string.location_locate_failed, name)
    }

@Composable
private fun memberStatus(
    onMap: MemberOnMap,
    step: LocateStep?,
    now: Instant,
    timeZone: TimeZone,
): ScreenStatus {
    val line = memberLine(onMap, now, timeZone).text
    val latest = onMap.latest?.takeIf { onMap.onMap }
    return when {
        step == LocateStep.Locating -> {
            ScreenStatus(stringResource(Res.string.location_phone_family_map_locating), StatusDot.Live)
        }

        onMap.sharing == SharingState.LocationOff || (latest != null && isStale(latest, now)) -> {
            ScreenStatus(line, StatusDot.Warning)
        }

        latest != null -> {
            val ago = agoText(latest.recordedAt, now, timeZone)
            ScreenStatus(
                stringResource(Res.string.location_map_card_ago_and_time, line, ago),
                if (onMap.lowOnBattery) StatusDot.Warning else StatusDot.Live,
            )
        }

        else -> {
            ScreenStatus(line)
        }
    }
}

@Composable
private fun MemberRow(
    onMap: MemberOnMap?,
    step: LocateStep?,
    actions: LocationMemberActions,
    onOptions: () -> Unit,
) {
    if (onMap == null) {
        // Who is on the map loads; for someone gone from it the screen closes.
        DockButtonRow(
            text = stringResource(Res.string.location_locate_action),
            onClick = {},
            icon = Res.drawable.ic_crosshair,
            onOptions = onOptions,
            enabled = false,
        )
        return
    }
    when (onMap.sharing) {
        SharingState.Sharing -> {
            val history = stringResource(Res.string.location_phone_family_map_history_of, onMap.member.displayName)
            DockButtonRow(
                text =
                    stringResource(
                        when (step) {
                            LocateStep.Locating -> Res.string.location_phone_family_map_locating
                            LocateStep.NoAnswer -> Res.string.location_locate_again
                            else -> Res.string.location_locate_action
                        },
                    ),
                onClick = actions.onLocate,
                icon = Res.drawable.ic_crosshair,
                onOptions = onOptions,
                secondary = DockAction(history, Res.drawable.ic_history, onClick = actions.onOpenHistory),
                busy = step == LocateStep.Locating,
            )
        }

        SharingState.LocationOff -> {
            DockButtonRow(
                text = stringResource(Res.string.location_map_card_open_history),
                onClick = actions.onOpenHistory,
                icon = Res.drawable.ic_history,
                onOptions = onOptions,
                main = false,
            )
        }

        else -> {
            val onMessage = actions.onMessage
            DockButtonRow(
                text =
                    if (onMessage != null) {
                        stringResource(Res.string.location_phone_family_map_message, onMap.member.displayName)
                    } else {
                        stringResource(Res.string.location_map_controls_show_everyone)
                    },
                onClick = onMessage ?: actions.onBack,
                icon = if (onMessage != null) Res.drawable.ic_message_circle else Res.drawable.ic_maximize,
                onOptions = onOptions,
                main = false,
            )
        }
    }
}

/** Where the person is: folded, one line; open, the details under the place's name. */
@Composable
private fun memberPanel(
    onMap: MemberOnMap,
    uiState: LocationMapUiState,
    view: PanelView,
    onViewChange: (PanelView) -> Unit,
    now: Instant,
    timeZone: TimeZone,
    actions: LocationMemberActions,
): RestingPanel {
    val line = memberLine(onMap, now, timeZone)
    val off = onMap.sharing == SharingState.LocationOff
    val latest = onMap.latest?.takeIf { off || onMap.sharing == SharingState.Sharing }
    val place = (latest?.placeName as? PlaceName.AtPlace)?.placeId?.let(uiState::place)
    val title =
        when {
            latest == null || off -> line.text
            else -> placeNameText(latest.placeName) ?: stringResource(Res.string.location_states_unnamed_place)
        }
    val ago = latest?.let { agoText(it.recordedAt, now, timeZone) }
    val supporting =
        when {
            latest == null || ago == null -> {
                null
            }

            off -> {
                placeNameText(latest.placeName)?.let { stringResource(Res.string.location_map_card_last_seen_near, ago, it) }
                    ?: stringResource(Res.string.location_map_card_last_seen_at, ago)
            }

            else -> {
                latest.batteryPercent?.let { stringResource(Res.string.location_phone_family_map_time_and_battery, ago, it.toString()) }
                    ?: ago
            }
        }
    val icon = if (off) line.icon else place?.icon?.drawable ?: line.icon.takeIf { latest == null }
    return RestingPanel(
        title = title,
        view = view,
        onViewChange = onViewChange,
        supporting = supporting.takeIf { off },
        folded = {
            RestingPanelLine(
                title = title,
                supporting = supporting,
                lead = { LeadTile(icon ?: Res.drawable.ic_map_pin) },
                onClick = { onViewChange(PanelView.Open) },
                modifier = Modifier.testTag("location-member-line"),
            )
        },
        open = {
            val name = onMap.member.displayName
            when {
                off -> {
                    PanelText(stringResource(Res.string.location_map_card_off_alert_body, name))
                }

                // They share, but their phone hasn't sent anything yet.
                latest == null && onMap.sharing == SharingState.Sharing -> {
                    PanelText(stringResource(Res.string.location_locate_no_answer_note))
                }

                latest == null -> {
                    PanelText(stringResource(Res.string.location_phone_family_map_back_when_sharing, name))
                }

                else -> {
                    PositionDetails(latest, now, timeZone)
                    if (uiState.locates[onMap.member.id]?.step == LocateStep.NoAnswer) {
                        PanelText(stringResource(Res.string.location_locate_no_answer_note))
                    }
                    PlaceOptions(onMap, latest, place, uiState, actions)
                }
            }
        },
    )
}

/** How old the position is, the battery, and how sure the spot is. */
@Composable
private fun PositionDetails(
    latest: LatestPosition,
    now: Instant,
    timeZone: TimeZone,
) {
    FactRow(
        listOfNotNull(
            Fact(shortAgoText(latest.recordedAt, now, timeZone), stringResource(Res.string.location_phone_family_map_updated)),
            latest.batteryPercent?.let {
                Fact(
                    stringResource(Res.string.location_states_battery_percent, it.toString()),
                    stringResource(Res.string.location_phone_family_map_battery),
                )
            },
            Fact(
                stringResource(Res.string.location_places_metres, latest.accuracyMeters.roundToInt().toString()),
                stringResource(Res.string.location_phone_family_map_accuracy),
            ),
        ),
    )
}

/** The member's alerts for the family's [place] the person is at, or a way to save the spot as one, for those with edit. */
@Composable
private fun PlaceOptions(
    onMap: MemberOnMap,
    latest: LatestPosition,
    place: Place?,
    uiState: LocationMapUiState,
    actions: LocationMemberActions,
) {
    if (place != null) {
        val alert = uiState.alerts.find { it.placeId == place.id && it.memberId == onMap.member.id }
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_place_alerts),
            supporting = alertText(onMap.member.displayName, place, alert),
            icon = if (alert?.onArrive == true || alert?.onLeave == true) Res.drawable.ic_bell_ring else Res.drawable.ic_bell,
            onClick = { actions.onOpenPlace(place.id) },
        )
    } else if (uiState.canEdit) {
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_save_as_place),
            icon = Res.drawable.ic_map_pin_plus,
            onClick = { actions.onNewPlaceAt(latest.position) },
        )
    }
}

@Composable
private fun alertText(
    name: String,
    place: Place,
    alert: PlaceAlert?,
): String =
    stringResource(
        when {
            alert?.onArrive == true && alert.onLeave -> Res.string.location_map_card_alert_both
            alert?.onArrive == true -> Res.string.location_map_card_alert_arrive
            alert?.onLeave == true -> Res.string.location_map_card_alert_leave
            else -> Res.string.location_map_card_alert_none
        },
        name,
        place.name,
    )

@Composable
private fun memberOptionsPanel(
    name: String?,
    actions: LocationMemberActions,
    onClose: () -> Unit,
    onOnlyMap: () -> Unit,
): DockPanel {
    val title = name ?: stringResource(Res.string.location_name)
    val options =
        listOfNotNull(
            actions.onMessage?.takeIf { name != null }?.let {
                Triple(stringResource(Res.string.location_phone_family_map_message, title), Res.drawable.ic_message_circle, it)
            },
            Triple(stringResource(Res.string.location_phone_family_map_places_and_alerts), Res.drawable.ic_bell, actions.onOpenPlaces),
            Triple(stringResource(Res.string.location_phone_family_map_only_map), Res.drawable.ic_maximize, onOnlyMap),
        )
    return DockPanel(key = "member-options", title = title, onClose = onClose) {
        PanelTitle(title)
        options.forEach { (text, icon, onChoose) ->
            OptionRow(text = text, icon = icon, onClick = closeThen(onChoose))
        }
    }
}
