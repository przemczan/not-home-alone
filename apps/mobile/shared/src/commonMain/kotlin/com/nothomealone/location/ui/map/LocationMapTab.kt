package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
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
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.setup.SharingMayStopBanner
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_check_in_sent
import com.nothomealone.resources.location_map_load_failed
import com.nothomealone.resources.location_phone_you_dot
import com.nothomealone.resources.location_phone_you_dot_not_sharing
import com.nothomealone.resources.location_phone_you_dot_paused
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.PersistentBottomSheet
import com.nothomealone.ui.components.PersistentSheetState
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberPersistentSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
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
 * history, and "Share my location" and the member's own "Your sharing" move to the Sharing tab with
 * [onShareMyLocation]. Check in (design 5.1), for a member with edit, opens its sheet, wired to [checkInViewModel];
 * once sent, the sheet closes and the tab says so. Who sees the member, on their own card, is read from their sharing,
 * as [sharingViewModel] has it for the Sharing tab.
 */
@Composable
fun LocationMapTab(
    navigator: ShellNavigator,
    onShareMyLocation: () -> Unit,
    viewModel: LocationMapViewModel = koinViewModel(key = "location-map"),
    checkInViewModel: CheckInViewModel = koinViewModel(key = "location-check-in"),
    sharingViewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val checkIn by checkInViewModel.uiState.collectAsStateWithLifecycle()
    val sharing by sharingViewModel.uiState.collectAsStateWithLifecycle()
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
        whoSeesYou = (sharing.sharing as? LoadState.Content)?.data?.let { yours -> whoSeesYou(yours) },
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

/** Who sees the member now, by name in the family's order, as their own card says it: those active who already see them. */
private fun whoSeesYou(yours: YourSharing): List<String> =
    yours.alreadySeeing.filter { it.state == MemberState.Active }.map { it.displayName }

/** What the Map tab's controls do: [LocationMapTab] wires them; tests pass only those they follow. */
internal class LocationMapActions(
    /** Pull to refresh and "Try again" on the list. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    /** A member tapped in the list, a chip or on the map, the member's own dot too; null closes their card. */
    val onSelect: (memberId: String?) -> Unit = {},
    val onOpenHistory: (memberId: String) -> Unit = {},
    /** "Share my location", and "Your sharing" on the member's own card: the Sharing tab. */
    val onShareMyLocation: () -> Unit = {},
    /** "Locate now" or "Locate again" on a member's card. */
    val onLocate: (memberId: String) -> Unit = {},
    /** Check in in the sheet's head; null hides it, as for a member without edit. */
    val onCheckIn: (() -> Unit)? = null,
)

/**
 * The family map filling the tab with the sheet floating over it (location-fixes design 1): at its lowest stop by
 * default, [initialStop] in tests, with the head and a row of chips; at its middle and top stops the members who share
 * with the member; or the card of the one picked, the member's own included (1.3 and 1.5), which opens at the middle
 * stop and goes back to the stop it came from as it closes. The map has its own states (2.5, and 4.2 as it fails to load)
 * and the list its own (2.3, 11.1, 11.7), so either shows while the other can't. The map's camera frames what the sheet
 * leaves, and its buttons and attribution stand just above the sheet; the buttons hide at the top stop. [banner] stands
 * above the map, Check in (5.1) in the sheet's head, and [snackbar]'s snackbars over the sheet's foot. [whoSeesYou]
 * names who sees the member on their own card, null until known.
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
    whoSeesYou: List<String>? = null,
    initialStop: SheetStop = SheetStop.Lowest,
    banner: @Composable () -> Unit = {},
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    Column(modifier = modifier.fillMaxSize()) {
        banner()
        BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val sheet = rememberPersistentSheetState(lowest = SHEET_LOWEST, middle = SHEET_MIDDLE, initialStop = initialStop)
            CardStops(sheet, cardOpen = uiState.selectedMemberId != null)
            val camera = rememberMapCamera(uiState.selectedMemberId)
            // The part of the map the sheet covers, at most to its middle stop: above it the map is covered whole.
            val covered = PaddingValues(bottom = sheet.height.coerceAtMost(maxHeight * SHEET_MIDDLE))
            FamilyMapArea(
                map = map,
                canSetUpMap = canSetUpMap,
                onRetry = actions.onRetryMap,
                renderers = renderers,
                modifier = Modifier.fillMaxSize(),
                messagePadding = covered,
            ) { spec ->
                MembersMap(spec, uiState, now, renderers, camera.focus(uiState), covered, this::onLoadFailed, actions.onSelect)
            }
            if (sheet.targetStop != SheetStop.Top) {
                MapButtons(
                    onYourLocation = uiState.yourDot?.let { { camera.showYou() } },
                    onShowEveryone = camera::showEveryone,
                    modifier =
                        Modifier
                            .align(Alignment.BottomEnd)
                            .padding(end = NhaSpacing.space3, bottom = sheet.height + NhaSpacing.space3),
                )
            }
            PersistentBottomSheet(state = sheet, modifier = Modifier.fillMaxSize().testTag("location-sheet")) {
                MembersSheet(uiState, now, timeZone, actions, whoSeesYou, lowest = sheet.targetStop == SheetStop.Lowest)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/**
 * A card opens at the middle stop and, as it closes, the sheet goes back to the stop it was at before (location-fixes
 * design 1.3). Another member's card opening over one leaves the sheet where it is, as does a card open already as the
 * tab comes back, such as after rotation, where the sheet keeps its own stop.
 */
@Composable
private fun CardStops(
    sheet: PersistentSheetState,
    cardOpen: Boolean,
) {
    var wasOpen by rememberSaveable { mutableStateOf(cardOpen) }
    var before by rememberSaveable { mutableStateOf<SheetStop?>(null) }
    LaunchedEffect(sheet, cardOpen) {
        if (cardOpen == wasOpen) return@LaunchedEffect
        wasOpen = cardOpen
        if (cardOpen) {
            before = sheet.currentStop
            sheet.moveTo(SheetStop.Middle)
        } else {
            before?.let { stop ->
                before = null
                sheet.moveTo(stop)
            }
        }
    }
}

/**
 * What the camera was asked to show last: everyone, as the tab opens, a card closes or "Show everyone" is tapped; the
 * member whose card opened; or the member's own dot, as "Your location" is tapped. Each tap frames again, though the
 * member panned since.
 */
@Stable
private class MapCamera {
    private var asked by mutableStateOf<Asked>(Asked.Everyone(0))

    fun showEveryone() {
        asked = Asked.Everyone(asked.taps + 1)
    }

    fun showYou() {
        asked = Asked.You(asked.taps + 1)
    }

    fun follow(memberId: String?) {
        asked = if (memberId == null) Asked.Everyone(asked.taps + 1) else Asked.Member(memberId, asked.taps)
    }

    /** The camera's focus in [uiState]: what was asked, or everyone while it isn't on the map. */
    fun focus(uiState: LocationMapUiState): MapFocus =
        when (val shown = asked) {
            is Asked.Member -> {
                val selected = uiState.selected
                val position = if (selected?.isYou == true) uiState.yourDot?.position else selected?.takeIf { it.onMap }?.latest?.position
                // Keyed by the member, so the camera follows a pick, never their moves.
                position?.let { MapFocus.On(it, key = shown.memberId) } ?: MapFocus.Everything(shown.taps)
            }

            is Asked.You -> {
                uiState.yourDot?.let { MapFocus.On(it.position, key = "you-${shown.taps}") } ?: MapFocus.Everything(shown.taps)
            }

            is Asked.Everyone -> {
                MapFocus.Everything(shown.taps)
            }
        }

    private sealed interface Asked {
        /** How many times a button asked, so each tap frames again. */
        val taps: Int

        data class Everyone(
            override val taps: Int,
        ) : Asked

        data class You(
            override val taps: Int,
        ) : Asked

        data class Member(
            val memberId: String,
            override val taps: Int,
        ) : Asked
    }
}

/** A [MapCamera] that follows the member whose card opens, [selectedMemberId], and frames everyone again as it closes. */
@Composable
private fun rememberMapCamera(selectedMemberId: String?): MapCamera {
    val camera = remember { MapCamera() }
    LaunchedEffect(camera, selectedMemberId) { camera.follow(selectedMemberId) }
    return camera
}

/** The map with the member's own dot and a marker for everyone else on it, its camera on [focus] in the part [covered] leaves. */
@Composable
private fun MembersMap(
    spec: FamilyMapSpec,
    uiState: LocationMapUiState,
    now: Instant,
    renderers: FamilyMapRenderers,
    focus: MapFocus,
    covered: PaddingValues,
    onLoadFailed: () -> Unit,
    onSelect: (memberId: String) -> Unit,
) {
    val members = (uiState.members as? LoadState.Content)?.data
    val pins = members?.let { memberPins(it, uiState.selectedMemberId, now, uiState.locatingIds) }.orEmpty()
    FamilyMap(
        spec = spec,
        markers = pins.map { it.toMarker() },
        you = uiState.you?.let { you -> uiState.yourDot?.toMapYou(you.member.id, you.member.colour) },
        focus = focus,
        onMarkerClick = onSelect,
        contentPadding = covered,
        onLoadFailed = onLoadFailed,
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

/** The member's own dot: in their colour while their family sees them, grey and named so otherwise (design 1.5). */
@Composable
private fun YourDot.toMapYou(
    memberId: String,
    colour: String,
): MapYou =
    MapYou(
        id = memberId,
        position = position,
        accuracyMeters = accuracyMeters,
        colour = if (seenByFamily) memberColor(colour).color else NhaTheme.colors.subtleForeground,
        label =
            stringResource(
                when (sharing) {
                    SharingState.Sharing -> Res.string.location_phone_you_dot
                    SharingState.Paused -> Res.string.location_phone_you_dot_paused
                    else -> Res.string.location_phone_you_dot_not_sharing
                },
            ),
    )

/**
 * The sheet's content: the open card, the member's own or another's, or the head over the list, or at the [lowest]
 * stop over the chips, in each state of the list.
 */
@Composable
private fun MembersSheet(
    uiState: LocationMapUiState,
    now: Instant,
    timeZone: TimeZone,
    actions: LocationMapActions,
    whoSeesYou: List<String>?,
    lowest: Boolean,
) {
    val selected = uiState.selected
    if (selected != null) {
        // System back closes the card, back to the list, as its X does.
        NavigationEventHandler(
            state = rememberNavigationEventState(NavigationEventInfo.None),
            isBackEnabled = true,
            onBackCompleted = { actions.onSelect(null) },
        )
        if (selected.isYou) {
            YourCard(
                you = selected,
                dot = uiState.yourDot,
                whoSeesYou = whoSeesYou,
                now = now,
                timeZone = timeZone,
                onClose = { actions.onSelect(null) },
                onOpenSharing = actions.onShareMyLocation,
                compact = lowest,
            )
        } else {
            MemberCard(
                onMap = selected,
                historyDays = uiState.historyDays,
                now = now,
                timeZone = timeZone,
                onClose = { actions.onSelect(null) },
                onOpenHistory = actions.onOpenHistory,
                locate = uiState.locates[selected.member.id],
                onLocate = actions.onLocate,
                compact = lowest,
            )
        }
        return
    }
    val members = (uiState.members as? LoadState.Content)?.data
    Column(modifier = Modifier.fillMaxSize()) {
        SharingWithYou(onMapCount = members?.onMap?.size ?: 0, onCheckIn = actions.onCheckIn)
        ScreenState(
            state = uiState.members,
            errorTitle = stringResource(Res.string.location_map_load_failed),
            onRetry = actions.onRefresh,
            skeleton = { MembersSkeleton() },
            isEmpty = { it.isEmpty },
            empty = { RefreshableLists(onRefresh = actions.onRefresh) { NobodySharesYet(actions.onShareMyLocation) } },
            timeZone = timeZone,
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) { loaded ->
            if (lowest) {
                MemberChips(members = loaded, you = uiState.yourDot, now = now, timeZone = timeZone, onSelect = actions.onSelect)
            } else {
                RefreshableLists(onRefresh = actions.onRefresh) {
                    MemberList(members = loaded, now = now, timeZone = timeZone, onSelect = actions.onSelect)
                }
            }
        }
    }
}

/** Rows with an avatar and two lines, while the list first loads (design 11.1). */
@Composable
private fun MembersSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth()) {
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

/** The sheet's lowest stop, as the design draws it: the handle, the head and one row of chips. */
private val SHEET_LOWEST = 148.dp

/** The sheet's middle stop: its share of the tab. */
private const val SHEET_MIDDLE = 0.55f
private const val SKELETON_ROWS = 3
private const val NAME_WIDTH = 0.6f
