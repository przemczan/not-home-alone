package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationHistoryRoute
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInNotice
import com.nothomealone.location.checkin.CheckInSheet
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.setup.SharingMayStopBanner
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.MapWithSheet
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.location_check_in_open
import com.nothomealone.resources.location_check_in_sent
import com.nothomealone.resources.location_map_load_failed
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Design 1.1: the Map tab, [LocationMapContent] wired to [viewModel], with "Sharing may stop" over it. While it is
 * in view the map's members are watched ([LocationMapViewModel.mapShown]); a card's History pushes the member's
 * history, and "Share my location" moves to the Sharing tab with [onShareMyLocation]. Check in (design 5.1), for a
 * member with edit, opens its sheet, wired to [checkInViewModel]; once sent, the sheet closes and the tab says so.
 */
@Composable
fun LocationMapTab(
    navigator: ShellNavigator,
    onShareMyLocation: () -> Unit,
    viewModel: LocationMapViewModel = koinViewModel(key = "location-map"),
    checkInViewModel: CheckInViewModel = koinViewModel(key = "location-check-in"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val checkIn by checkInViewModel.uiState.collectAsStateWithLifecycle()
    val checkInSheet = rememberBottomSheetState()
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    LaunchedEffect(checkInViewModel) {
        checkInViewModel.notices.collect { notice ->
            when (notice) {
                CheckInNotice.Sent -> {
                    launch { checkInSheet.hide() }
                    launch { snackbar.show(getString(Res.string.location_check_in_sent)) }
                }
            }
        }
    }
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    LifecycleResumeEffect(viewModel) {
        viewModel.mapShown()
        onPauseOrDispose { viewModel.mapHidden() }
    }
    LocationMapContent(
        uiState = uiState,
        map = map,
        canSetUpMap = actsAsAdmin(LocalShellChrome.current.member),
        now = now,
        renderers = renderers,
        actions =
            LocationMapActions(
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onSelect = viewModel::select,
                onOpenHistory = { navigator.push(LocationHistoryRoute(it)) },
                onShareMyLocation = onShareMyLocation,
                onLocate = viewModel::locate,
                onCheckIn =
                    if (checkIn.canCheckIn) {
                        {
                            checkInViewModel.onOpen()
                            scope.launch { checkInSheet.show() }
                        }
                    } else {
                        null
                    },
            ),
        banner = { SharingMayStopBanner() },
        snackbar = snackbar,
    )
    CheckInSheet(
        state = checkInSheet,
        uiState = checkIn,
        actions =
            CheckInActions(
                onText = checkInViewModel::onText,
                onRecipient = checkInViewModel::onRecipient,
                onPostToChat = checkInViewModel::onPostToChat,
                onSend = checkInViewModel::onSend,
            ),
    )
}

/** What the Map tab's controls do: [LocationMapTab] wires them; tests pass only those they follow. */
internal class LocationMapActions(
    /** Pull to refresh and "Try again" on the list. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    /** A member tapped in the list or on the map; null closes their card. */
    val onSelect: (memberId: String?) -> Unit = {},
    val onOpenHistory: (memberId: String) -> Unit = {},
    val onShareMyLocation: () -> Unit = {},
    /** "Locate now" or "Locate again" on a member's card. */
    val onLocate: (memberId: String) -> Unit = {},
    /** Check in over the map; null hides it, as for a member without edit. */
    val onCheckIn: (() -> Unit)? = null,
)

/**
 * The family map filling the tab with the sheet over its lower half (design 1.1 on a phone): the members who
 * share with the member, or the card of the one picked in the list or on the map (1.2). The map has its own
 * states (2.5) and the list its own (2.3, 11.1, 11.7), so either shows while the other can't. [banner] stands
 * above the map; Check in (5.1) stands over the map's lower right, just above the sheet, and [snackbar]'s
 * snackbars over the sheet's foot.
 */
@Composable
internal fun LocationMapContent(
    uiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    now: Instant,
    renderers: FamilyMapRenderers,
    actions: LocationMapActions,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    banner: @Composable () -> Unit = {},
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    Column(modifier = modifier.fillMaxSize()) {
        banner()
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            MapWithSheet(
                sheetFraction = SHEET_HEIGHT,
                map = { mapModifier ->
                    FamilyMapArea(map, canSetUpMap, actions.onRetryMap, renderers, modifier = mapModifier) { spec ->
                        MembersMap(spec, uiState, now, renderers, actions.onSelect)
                    }
                },
                sheetModifier = Modifier.testTag("location-sheet"),
                overMap = { actions.onCheckIn?.let { CheckInButton(it) } },
            ) {
                MembersSheet(uiState, now, timeZone, actions)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** Check in, at the lower right of the map's part above the sheet. */
@Composable
private fun CheckInButton(onClick: () -> Unit) {
    Box(modifier = Modifier.fillMaxWidth().fillMaxHeight(1f - SHEET_HEIGHT), contentAlignment = Alignment.BottomEnd) {
        Button(
            text = stringResource(Res.string.location_check_in_open),
            onClick = onClick,
            leadingIcon = Res.drawable.ic_map_pin,
            modifier = Modifier.padding(NhaSpacing.space4).testTag("location-check-in"),
        )
    }
}

/** The map with a marker for everyone on it, close up on the member whose card is open. */
@Composable
private fun MembersMap(
    spec: FamilyMapSpec,
    uiState: LocationMapUiState,
    now: Instant,
    renderers: FamilyMapRenderers,
    onSelect: (memberId: String) -> Unit,
) {
    val members = (uiState.members as? LoadState.Content)?.data
    val pins = members?.let { memberPins(it, uiState.selectedMemberId, now, uiState.locatingIds) }.orEmpty()
    val focusOn =
        uiState.selected
            ?.takeIf { it.onMap }
            ?.latest
            ?.position
    FamilyMap(
        spec = spec,
        markers = pins.map { it.toMarker() },
        // Keyed by the member, so the camera follows a pick, never their moves.
        focus = focusOn?.let { MapFocus.On(it, key = uiState.selectedMemberId.orEmpty()) } ?: MapFocus.Everything(),
        onMarkerClick = onSelect,
        renderers = renderers,
        modifier = Modifier.fillMaxSize().testTag("location-map"),
    )
}

@Composable
private fun MemberPin.toMarker(): MapMarker =
    MapMarker(
        id = memberId,
        position = position,
        accuracyMeters = accuracyMeters,
        initials = initials(name),
        colour = memberColor(colour).color,
        selected = selected,
        stale = faded,
        locating = locating,
    )

/** The sheet's content: the list, or the open card, in each state of the list. */
@Composable
private fun MembersSheet(
    uiState: LocationMapUiState,
    now: Instant,
    timeZone: TimeZone,
    actions: LocationMapActions,
) {
    ScreenState(
        state = uiState.members,
        errorTitle = stringResource(Res.string.location_map_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { MembersSkeleton() },
        isEmpty = { it.isEmpty },
        empty = { RefreshableLists(onRefresh = actions.onRefresh) { NobodySharesYet(actions.onShareMyLocation) } },
        timeZone = timeZone,
        modifier = Modifier.fillMaxSize(),
    ) { members ->
        val selected = uiState.selected
        if (selected == null) {
            RefreshableLists(onRefresh = actions.onRefresh) {
                MemberList(members = members, now = now, timeZone = timeZone, onSelect = actions.onSelect)
            }
        } else {
            // System back closes the card, back to the list, as its X does.
            NavigationEventHandler(
                state = rememberNavigationEventState(NavigationEventInfo.None),
                isBackEnabled = true,
                onBackCompleted = { actions.onSelect(null) },
            )
            MemberCard(
                onMap = selected,
                historyDays = uiState.historyDays,
                now = now,
                timeZone = timeZone,
                onClose = { actions.onSelect(null) },
                onOpenHistory = actions.onOpenHistory,
                locate = uiState.locates[selected.member.id],
                onLocate = actions.onLocate,
            )
        }
    }
}

/** Rows with an avatar and two lines, while the list first loads (design 11.1). */
@Composable
private fun MembersSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth()) {
            SharingWithYou(onMapCount = 0)
            repeat(SKELETON_ROWS) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SkeletonCircle(size = NhaSpacing.space10)
                    Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space3Point5))
                }
            }
        }
    }
}

/** The sheet's share of the map's height, as the phone frames draw it. */
private const val SHEET_HEIGHT = 0.5f
private const val SKELETON_ROWS = 3
private const val NAME_WIDTH = 0.6f
