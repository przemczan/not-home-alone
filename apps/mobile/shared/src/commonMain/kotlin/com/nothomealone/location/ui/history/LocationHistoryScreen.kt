package com.nothomealone.location.ui.history

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInNotices
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.checkin.checkInPanel
import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.data.isNotSharedWithYou
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.turnOnSlot
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.FamilyMapAreaState
import com.nothomealone.location.ui.FamilyMapDockRow
import com.nothomealone.location.ui.map.LocateNotices
import com.nothomealone.location.ui.map.LocateStep
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.LocationMapViewModel
import com.nothomealone.location.ui.map.isStale
import com.nothomealone.location.ui.map.markerLabel
import com.nothomealone.location.ui.rememberFamilyMapAreaState
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.members.Member
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_today
import com.nothomealone.resources.common_moments_yesterday
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_crosshair
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.ic_maximize
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.location_check_in_offline
import com.nothomealone.resources.location_check_in_open
import com.nothomealone.resources.location_history_foot_note
import com.nothomealone.resources.location_history_kept_newest_only
import com.nothomealone.resources.location_history_none
import com.nothomealone.resources.location_history_not_shared
import com.nothomealone.resources.location_history_not_shared_unnamed
import com.nothomealone.resources.location_history_stopped
import com.nothomealone.resources.location_history_timeline
import com.nothomealone.resources.location_history_title
import com.nothomealone.resources.location_history_title_unknown
import com.nothomealone.resources.location_history_today
import com.nothomealone.resources.location_history_yesterday
import com.nothomealone.resources.location_locate_action
import com.nothomealone.resources.location_locate_again
import com.nothomealone.resources.location_phone_family_map_locating
import com.nothomealone.resources.location_phone_family_map_message
import com.nothomealone.resources.location_phone_family_map_only_map
import com.nothomealone.resources.location_phone_family_map_places_and_alerts
import com.nothomealone.resources.location_phone_family_map_your_history
import com.nothomealone.resources.location_phone_history_deleted
import com.nothomealone.resources.location_phone_history_from_to
import com.nothomealone.resources.location_phone_history_getting
import com.nothomealone.resources.location_phone_history_kept_days
import com.nothomealone.resources.location_phone_history_newest_only
import com.nothomealone.resources.location_phone_history_no_positions
import com.nothomealone.resources.location_phone_history_not_loaded
import com.nothomealone.resources.location_phone_history_not_shared_with_you
import com.nothomealone.resources.location_phone_history_nothing_known
import com.nothomealone.resources.location_phone_history_nothing_yet
import com.nothomealone.resources.location_phone_history_on_the_way
import com.nothomealone.resources.location_phone_history_one_position
import com.nothomealone.resources.location_phone_history_other_day
import com.nothomealone.resources.location_phone_history_to_now
import com.nothomealone.resources.location_sharing_delete_dialog_backups
import com.nothomealone.resources.location_sharing_delete_dialog_body
import com.nothomealone.resources.location_sharing_delete_dialog_title
import com.nothomealone.resources.location_sharing_history_delete
import com.nothomealone.resources.location_states_hours
import com.nothomealone.resources.location_states_minutes
import com.nothomealone.resources.location_states_not_sharing
import com.nothomealone.resources.location_your_location_history_kept
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.membermessage.memberMessageAction
import com.nothomealone.states.clockTime
import com.nothomealone.text.shortMonthName
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.DayStrip
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.StripDay
import com.nothomealone.ui.components.TimelineDot
import com.nothomealone.ui.components.TimelineRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.launch
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/**
 * A member's history, pushed from their screen or from Your location: [LocationHistoryContent] wired to [viewModel], to
 * the map's own for Locate now and the family's places, and to the member's check-in. A delete says it is done, or why
 * not, in a snackbar.
 */
@Composable
fun LocationHistoryScreen(
    memberId: String,
    navigator: ShellNavigator,
    viewModel: LocationHistoryViewModel = koinViewModel(key = "location-history-$memberId") { parametersOf(memberId) },
    mapViewModel: LocationMapViewModel = koinViewModel(key = "location-history-map"),
    checkInViewModel: CheckInViewModel = koinViewModel(key = "location-history-check-in"),
    turnOnViewModel: TurnOnViewModel = koinViewModel(key = "location-turn-on"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val mapUiState by mapViewModel.uiState.collectAsStateWithLifecycle()
    val checkIn by checkInViewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val snackbar = rememberSnackbarHostState()
    val panels = remember { HistoryPanels() }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                HistoryNotice.Deleted -> launch { snackbar.show(getString(Res.string.location_phone_history_deleted)) }
                is HistoryNotice.DeleteFailed -> launch { snackbar.show(getString(failureText(notice.cause))) }
            }
        }
    }
    val turnOnPanel = turnOnSlot(navigator, turnOnViewModel)
    CheckInNotices(
        viewModel = checkInViewModel,
        snackbar = snackbar,
        onSent = { panels.checkInOpen = false },
        onAskToTurnOn = turnOnViewModel::ask,
        askingToTurnOn = turnOnPanel != null,
        onBack = { panels.checkInOpen = true },
    )
    LocationHistoryContent(
        memberId = memberId,
        uiState = uiState,
        mapUiState = mapUiState,
        map = map,
        now = now,
        renderers = renderers,
        checkIn = checkIn,
        panels = panels,
        turnOnPanel = turnOnPanel,
        offlineStatus = rememberOfflineStatus(uiState.positions),
        actions =
            LocationHistoryActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onDay = viewModel::showDay,
                onLocate = {
                    // The position it brings is today's.
                    viewModel.showToday()
                    mapViewModel.locate(memberId)
                },
                onCheckIn = checkInViewModel::onOpen.takeIf { checkIn.canCheckIn == true },
                checkIn = CheckInActions(checkInViewModel),
                onMessage = memberMessageAction(memberId, uiState.member?.displayName.orEmpty(), navigator, snackbar),
                onOpenPlaces = { navigator.push(LocationPlacesRoute) },
                onDeleteHistory = viewModel::onDeleteHistory,
                onDeleteHistoryConfirmed = viewModel::onDeleteHistoryConfirmed,
                onDeleteHistoryDismissed = viewModel::onDeleteHistoryDismissed,
            ),
        snackbar = snackbar,
    )
}

/** What the history's controls do: [LocationHistoryScreen] wires them; tests pass only those they follow. */
internal class LocationHistoryActions(
    val onBack: () -> Unit = {},
    /** "Try again" on the day's positions. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onDay: (LocalDate) -> Unit = {},
    val onLocate: () -> Unit = {},
    /** The member's own check-in opens, and starts afresh; null for one without edit. */
    val onCheckIn: (() -> Unit)? = null,
    val checkIn: CheckInActions = CheckInActions(),
    /** Writes to them; null while no module offers it. */
    val onMessage: (() -> Unit)? = null,
    val onOpenPlaces: () -> Unit = {},
    /** "Delete my history", on the member's own history. */
    val onDeleteHistory: () -> Unit = {},
    val onDeleteHistoryConfirmed: () -> Unit = {},
    val onDeleteHistoryDismissed: () -> Unit = {},
)

/** Which of the history's panels are open; the delete's question is the view model's, over the options. */
internal class HistoryPanels {
    var optionsOpen by mutableStateOf(false)
    var checkInOpen by mutableStateOf(false)
}

/**
 * [memberId]'s path on the day shown, in their colour on a map that fills the screen, with their newest position and
 * the family's places. The resting panel shows the days there are, and open the day's steps under them; times they
 * didn't share with the member leave gaps, and it says so. A tap on the map leaves only the map.
 *
 * The wide button is Locate now, or Check in on the member's own history; for someone who doesn't share a message to
 * them. While the map or the day couldn't load it is Try again. How long the family keeps history is in the header and
 * over the options, which end with "Delete my history" on the member's own.
 */
@Composable
internal fun LocationHistoryContent(
    memberId: String,
    uiState: LocationHistoryUiState,
    mapUiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    now: Instant,
    renderers: FamilyMapRenderers,
    actions: LocationHistoryActions,
    timeZone: TimeZone = deviceTimeZone(),
    initialView: PanelView = PanelView.Folded,
    checkIn: CheckInUiState = CheckInUiState(),
    panels: HistoryPanels = remember { HistoryPanels() },
    /** The question to turn location on, in place of any other panel while it is asked. */
    turnOnPanel: DockPanel? = null,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val member = uiState.member
    val step = mapUiState.locates[memberId]?.step
    var view by rememberSaveable { mutableStateOf(initialView) }
    val area = rememberFamilyMapAreaState()
    LocateNotices(step, member?.displayName, snackbar)
    val title =
        when {
            uiState.isYou -> stringResource(Res.string.location_phone_family_map_your_history)
            member != null -> stringResource(Res.string.location_history_title, member.displayName)
            else -> stringResource(Res.string.location_history_title_unknown)
        }
    ScreenLayout(
        title = title,
        status = offlineStatus ?: historyStatus(uiState, step, timeZone),
        onBack = actions.onBack,
        fullScreen = true,
        dock = { dock ->
            Dock(
                state = dock,
                panel = turnOnPanel ?: openPanel(title, uiState, checkIn, panels, actions, onOnlyMap = { view = PanelView.OnlyMap }),
                resting =
                    daysPanel(
                        title = title,
                        uiState = uiState,
                        latest = mapUiState.member(memberId)?.latest,
                        places = mapUiState.places,
                        view = view,
                        onViewChange = { view = it },
                        now = now,
                        timeZone = timeZone,
                        onDay = actions.onDay,
                    ),
                snackbar = snackbar,
            ) {
                HistoryRow(memberId, uiState, mapUiState, map, area, actions, panels, checkIn.canCheckIn, offline = offlineStatus != null)
            }
        },
    ) { padding ->
        FamilyMapArea(
            map = map,
            canSetUpMap = uiState.canSetUpMap,
            renderers = renderers,
            state = area,
            messagePadding = padding,
        ) { spec, onLoadFailed ->
            PathMap(
                spec = spec,
                member = member,
                day = uiState.day,
                // A path loaded before the member stopped sharing isn't the viewer's to see any more.
                points = uiState.shownPoints.orEmpty(),
                places = mapUiState.places,
                locating = step == LocateStep.Locating,
                renderers = renderers,
                covered = padding,
                onLoadFailed = onLoadFailed,
                onMarkerClick = { view = PanelView.Open },
                onMapTap = { view = if (view == PanelView.OnlyMap) PanelView.Folded else PanelView.OnlyMap },
            )
        }
    }
}

/** The day's positions while they are the viewer's to see; null while there are none in. */
private val LocationHistoryUiState.shownPoints: List<PathPoint>?
    get() = (positions as? LoadState.Content)?.data?.takeUnless { positions.isNotSharedWithYou() }

/** The header's line: the day and how long history is kept, or what keeps the day from showing. */
@Composable
private fun historyStatus(
    uiState: LocationHistoryUiState,
    step: LocateStep?,
    timeZone: TimeZone,
): ScreenStatus {
    val positions = uiState.positions
    val today = uiState.today
    val day = uiState.day
    val kept = uiState.historyDays
    return when {
        step == LocateStep.Locating -> {
            ScreenStatus(stringResource(Res.string.location_phone_family_map_locating), StatusDot.Live)
        }

        positions.isNotSharedWithYou() -> {
            ScreenStatus(stringResource(Res.string.location_states_not_sharing))
        }

        positions is LoadState.Error -> {
            couldNotLoadStatus()
        }

        positions !is LoadState.Content || today == null || day == null -> {
            gettingStatus(Res.string.location_phone_history_getting)
        }

        positions.staleError != null -> {
            couldNotLoadStatus(asOf = clockTime(positions.loadedAt, timeZone))
        }

        kept == 0 -> {
            ScreenStatus(stringResource(Res.string.location_phone_history_newest_only))
        }

        positions.data.isEmpty() -> {
            ScreenStatus(stringResource(Res.string.location_phone_history_no_positions, dayName(day, today)))
        }

        kept == null -> {
            ScreenStatus(dayName(day, today))
        }

        else -> {
            ScreenStatus(pluralStringResource(Res.plurals.location_phone_history_kept_days, kept, dayName(day, today), kept))
        }
    }
}

/** The day's path in the member's colour, with a marker at its newest position; everything framed, once a [day]. */
@Composable
private fun PathMap(
    spec: FamilyMapSpec,
    member: Member?,
    day: LocalDate?,
    points: List<PathPoint>,
    places: List<Place>,
    locating: Boolean,
    renderers: FamilyMapRenderers,
    covered: PaddingValues,
    onLoadFailed: () -> Unit,
    onMarkerClick: () -> Unit,
    onMapTap: () -> Unit,
) {
    val colour = memberColor(member?.colour).color
    val placeColour = NhaTheme.colors.info
    val newest = points.lastOrNull()
    val markers =
        if (member == null || newest == null) {
            emptyList()
        } else {
            listOf(
                MapMarker(
                    id = member.id,
                    position = newest.position,
                    accuracyMeters = newest.accuracyMeters,
                    initials = initials(member.displayName),
                    colour = colour,
                    label = markerLabel(listOf(member.displayName), place = null, selected = true),
                    selected = true,
                    locating = locating,
                ),
            )
        }
    FamilyMap(
        spec = spec,
        markers = markers,
        path = MapPath(points.map { it.position }, colour).takeIf { member != null },
        places = places.map { MapPlace(it.id, it.centre, it.radiusMeters.toDouble(), placeColour, it.name, it.icon) },
        // Keyed by the day, so a path that grows as they move leaves the member's panning be.
        focus = MapFocus.Everything(key = day),
        onMarkerClick = { onMarkerClick() },
        onMapTap = onMapTap,
        contentPadding = covered,
        onLoadFailed = onLoadFailed,
        renderers = renderers,
        modifier = Modifier.fillMaxSize().testTag("location-history-map"),
    )
}

/** The dock's row: options and the one wide button. Checking in waits while [offline]. */
@Composable
private fun HistoryRow(
    memberId: String,
    uiState: LocationHistoryUiState,
    mapUiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    area: FamilyMapAreaState,
    actions: LocationHistoryActions,
    panels: HistoryPanels,
    /** Null while it isn't known. */
    canCheckIn: Boolean?,
    offline: Boolean,
) {
    val scope = rememberCoroutineScope()
    val onOptions = { panels.optionsOpen = true }
    val dayFailed = uiState.positions is LoadState.Error && !uiState.positions.isNotSharedWithYou()
    val step = mapUiState.locates[memberId]?.step
    val membersLoading = mapUiState.members is LoadState.Loading
    val onCheckIn = actions.onCheckIn
    val onMessage = actions.onMessage
    val name = uiState.member?.displayName ?: mapUiState.member(memberId)?.member?.displayName
    when {
        area.failed(map) -> {
            FamilyMapDockRow(
                map = map,
                state = area,
                canSetUpMap = uiState.canSetUpMap,
                onRetry = {
                    actions.onRetryMap()
                    if (dayFailed) actions.onRefresh()
                },
                onOptions = onOptions,
            )
        }

        dayFailed -> {
            DockTryAgainRow(onClick = { scope.launch { actions.onRefresh() } }, onOptions = onOptions)
        }

        uiState.isYou && canCheckIn == null && onCheckIn == null -> {
            DockButtonRow(
                text = stringResource(Res.string.location_check_in_open),
                icon = Res.drawable.ic_map_pin_check,
                onClick = {},
                enabled = false,
                onOptions = onOptions,
            )
        }

        uiState.isYou && onCheckIn != null -> {
            DockButtonRow(
                text = stringResource(if (offline) Res.string.location_check_in_offline else Res.string.location_check_in_open),
                icon = Res.drawable.ic_map_pin_check,
                enabled = !offline,
                onClick = {
                    onCheckIn()
                    panels.checkInOpen = true
                },
                onOptions = onOptions,
            )
        }

        !uiState.isYou && (membersLoading || mapUiState.member(memberId)?.sharing == SharingState.Sharing) -> {
            DockButtonRow(
                text =
                    stringResource(
                        when (step) {
                            LocateStep.Locating -> Res.string.location_phone_family_map_locating
                            LocateStep.NoAnswer -> Res.string.location_locate_again
                            else -> Res.string.location_locate_action
                        },
                    ),
                icon = Res.drawable.ic_crosshair,
                onClick = actions.onLocate,
                onOptions = onOptions,
                enabled = !membersLoading,
                busy = step == LocateStep.Locating,
            )
        }

        !uiState.isYou && name != null && onMessage != null -> {
            DockButtonRow(
                text = stringResource(Res.string.location_phone_family_map_message, name),
                icon = Res.drawable.ic_message_circle,
                onClick = onMessage,
                onOptions = onOptions,
                main = false,
            )
        }

        else -> {
            DockButtonRow(
                text = stringResource(Res.string.location_phone_family_map_places_and_alerts),
                icon = Res.drawable.ic_bell,
                onClick = actions.onOpenPlaces,
                onOptions = onOptions,
                main = false,
            )
        }
    }
}

/** The days there are, whatever the view; open, the steps of the one shown. Null until today is known. */
@Composable
private fun daysPanel(
    title: String,
    uiState: LocationHistoryUiState,
    latest: LatestPosition?,
    places: List<Place>,
    view: PanelView,
    onViewChange: (PanelView) -> Unit,
    now: Instant,
    timeZone: TimeZone,
    onDay: (LocalDate) -> Unit,
): RestingPanel? {
    val today = uiState.today ?: return null
    val days = uiState.days
    return RestingPanel(
        title = title,
        view = view,
        onViewChange = onViewChange,
        heading = false,
        folded = {
            DayStrip(
                days =
                    days.map {
                        StripDay(
                            weekday = stringResource(shortWeekday(it.dayOfWeek)),
                            number = it.day.toString(),
                            label = dayLabel(it, today),
                            today = it == today,
                        )
                    },
                selected = days.indexOf(uiState.day),
                onSelect = { onDay(days[it]) },
                modifier = Modifier.testTag("location-history-days"),
            )
        },
        open = { DaySteps(uiState, latest, places, now, timeZone) },
    )
}

/** The day's steps, newest first, or why there are none; [latest] is the member's newest position, as the map has it. */
@Composable
private fun DaySteps(
    uiState: LocationHistoryUiState,
    latest: LatestPosition?,
    places: List<Place>,
    now: Instant,
    timeZone: TimeZone,
) {
    val positions = uiState.positions
    val name = uiState.member?.displayName
    when {
        positions.isNotSharedWithYou() -> {
            PanelText(
                text =
                    name?.let { stringResource(Res.string.location_history_not_shared, it) }
                        ?: stringResource(Res.string.location_history_not_shared_unnamed),
                modifier = Modifier.padding(top = NhaSpacing.space2).testTag("location-history-not-shared"),
            )
        }

        positions is LoadState.Error -> {
            PanelText(stringResource(Res.string.location_phone_history_not_loaded), Modifier.padding(top = NhaSpacing.space2))
        }

        positions !is LoadState.Content -> {
            PartLoading()
        }

        positions.data.isEmpty() -> {
            PanelText(
                text =
                    stringResource(
                        when {
                            uiState.historyDays == 0 -> Res.string.location_history_kept_newest_only
                            uiState.isYou && uiState.day == uiState.today -> Res.string.location_phone_history_nothing_yet
                            else -> Res.string.location_history_none
                        },
                    ),
                modifier = Modifier.padding(top = NhaSpacing.space2).testTag("location-history-none"),
            )
        }

        else -> {
            val steps = remember(positions.data, places) { stepsOf(positions.data, places) }
            val timeline = stringResource(Res.string.location_history_timeline)
            Column(modifier = Modifier.semantics { contentDescription = timeline }.testTag("location-history-timeline")) {
                steps.forEachIndexed { index, step ->
                    // A phone silent for long may be anywhere by now. Only the newest position says whether it is so at rest.
                    val silentAtRest = latest?.recordedAt == step.to && latest.silentAtRest
                    val current = index == 0 && uiState.day == uiState.today && !isStale(step.to, silentAtRest, now)
                    StepRow(step, current, first = index == 0, last = index == steps.lastIndex, uiState.isYou, now, timeZone)
                }
            }
            // Your own history has no times you didn't share with yourself.
            if (name != null && !uiState.isYou) PanelHint(stringResource(Res.string.location_history_foot_note, name))
        }
    }
}

@Composable
private fun StepRow(
    step: HistoryStep,
    current: Boolean,
    first: Boolean,
    last: Boolean,
    isYou: Boolean,
    now: Instant,
    timeZone: TimeZone,
) {
    val from = clockTime(step.from, timeZone)
    val toNow = current && step is HistoryStep.Stay
    TimelineRow(
        title =
            when (step) {
                is HistoryStep.Stay -> {
                    step.place?.name
                        ?: stringResource(
                            if (step.from == step.to) {
                                Res.string.location_phone_history_one_position
                            } else {
                                Res.string.location_history_stopped
                            },
                        )
                }

                is HistoryStep.OnTheWay -> {
                    stringResource(Res.string.location_phone_history_on_the_way)
                }

                is HistoryStep.Gap -> {
                    stringResource(
                        if (isYou) {
                            Res.string.location_phone_history_nothing_known
                        } else {
                            Res.string.location_phone_history_not_shared_with_you
                        },
                    )
                }
            },
        supporting = durationText((if (toNow) now else step.to) - step.from),
        value =
            when {
                toNow -> stringResource(Res.string.location_phone_history_to_now, from)
                step.from == step.to -> from
                else -> stringResource(Res.string.location_phone_history_from_to, from, clockTime(step.to, timeZone))
            },
        first = first,
        last = last,
        dot =
            when {
                step is HistoryStep.Gap -> TimelineDot.Unknown
                current -> TimelineDot.Now
                else -> TimelineDot.Past
            },
    )
}

/** "1 h 49 min", "12 min" or "2 h"; null under a minute. */
@Composable
private fun durationText(duration: Duration): String? {
    val hours = duration.inWholeHours.toInt()
    val minutes = (duration - hours.hours).inWholeMinutes.toInt()
    return listOfNotNull(
        hours.takeIf { it > 0 }?.let { pluralStringResource(Res.plurals.location_states_hours, it, it) },
        minutes.takeIf { it > 0 }?.let { pluralStringResource(Res.plurals.location_states_minutes, it, it) },
    ).joinToString(" ").ifEmpty { null }
}

/** The panel open over the days: the delete's question, else the check-in, else the options; null for none. */
@Composable
private fun openPanel(
    title: String,
    uiState: LocationHistoryUiState,
    checkIn: CheckInUiState,
    panels: HistoryPanels,
    actions: LocationHistoryActions,
    onOnlyMap: () -> Unit,
): DockPanel? =
    when {
        uiState.askingToDelete || uiState.deleting -> {
            questionPanel(
                key = "delete-history",
                title = stringResource(Res.string.location_sharing_delete_dialog_title),
                text =
                    stringResource(Res.string.location_sharing_delete_dialog_body) + " " +
                        stringResource(Res.string.location_sharing_delete_dialog_backups),
                act = stringResource(Res.string.location_sharing_history_delete),
                onAct = {
                    // Not back to the options once it is deleted.
                    panels.optionsOpen = false
                    actions.onDeleteHistoryConfirmed()
                },
                onClose = actions.onDeleteHistoryDismissed,
                busy = uiState.deleting,
            )
        }

        panels.checkInOpen -> {
            checkInPanel(checkIn, actions.checkIn, onClose = { panels.checkInOpen = false })
        }

        panels.optionsOpen -> {
            optionsPanel(
                title = title,
                uiState = uiState,
                actions = actions,
                onDelete = {
                    // The options wait behind the question, which returns to them.
                    panels.optionsOpen = true
                    actions.onDeleteHistory()
                },
                onClose = { panels.optionsOpen = false },
                onOnlyMap = onOnlyMap,
            )
        }

        else -> {
            null
        }
    }

@Composable
private fun optionsPanel(
    title: String,
    uiState: LocationHistoryUiState,
    actions: LocationHistoryActions,
    onDelete: () -> Unit,
    onClose: () -> Unit,
    onOnlyMap: () -> Unit,
): DockPanel {
    val name = uiState.member?.displayName
    val kept =
        uiState.historyDays?.let {
            if (it == 0) {
                stringResource(Res.string.location_phone_history_newest_only)
            } else {
                pluralStringResource(Res.plurals.location_your_location_history_kept, it, it)
            }
        }
    return DockPanel(key = "history-options", title = title, onClose = onClose) {
        PanelTitle(title, supporting = kept)
        if (!uiState.isYou) {
            if (name != null && actions.onMessage != null) {
                OptionRow(
                    text = stringResource(Res.string.location_phone_family_map_message, name),
                    icon = Res.drawable.ic_message_circle,
                    onClick = closeThen(actions.onMessage),
                )
            }
            OptionRow(
                text = stringResource(Res.string.location_phone_family_map_places_and_alerts),
                icon = Res.drawable.ic_bell,
                onClick = closeThen(actions.onOpenPlaces),
            )
        }
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_only_map),
            icon = Res.drawable.ic_maximize,
            onClick = closeThen(onOnlyMap),
        )
        if (uiState.isYou) {
            OptionRow(
                text = stringResource(Res.string.location_sharing_history_delete),
                icon = Res.drawable.ic_trash_2,
                destructive = true,
                onClick = closeThen(onDelete),
                modifier = Modifier.testTag("location-delete-history"),
            )
        }
    }
}

/** The day in the header: "Today", "Yesterday", "Wed, 16 Dec". */
@Composable
private fun dayName(
    day: LocalDate,
    today: LocalDate,
): String =
    when (day) {
        today -> stringResource(Res.string.common_moments_today)
        today.minus(1, DateTimeUnit.DAY) -> stringResource(Res.string.common_moments_yesterday)
        else -> dayLabel(day, today)
    }

/** A day as screen readers say it: "Today, 19 Dec", "Yesterday, 18 Dec", "Wed, 16 Dec". */
@Composable
private fun dayLabel(
    day: LocalDate,
    today: LocalDate,
): String {
    val date = stringResource(Res.string.mobile_dates_day_month, day.day.toString(), stringResource(shortMonthName(day.month)))
    return when (day) {
        today -> stringResource(Res.string.location_history_today, date)
        today.minus(1, DateTimeUnit.DAY) -> stringResource(Res.string.location_history_yesterday, date)
        else -> stringResource(Res.string.location_phone_history_other_day, stringResource(shortWeekday(day.dayOfWeek)), date)
    }
}
