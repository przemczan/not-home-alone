package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationAddPlaceRoute
import com.nothomealone.location.LocationHistoryRoute
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInNotice
import com.nothomealone.location.checkin.CheckInSheet
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.places.PlaceCard
import com.nothomealone.location.places.PlacesSheetList
import com.nothomealone.location.setup.SharingMayStopBanner
import com.nothomealone.location.sharing.YourLocationCapsule
import com.nothomealone.location.sharing.YourLocationNotices
import com.nothomealone.location.sharing.YourLocationSheet
import com.nothomealone.location.sharing.rememberYourLocationState
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_check_in_sent
import com.nothomealone.resources.location_places_added
import com.nothomealone.resources.location_sharing_undo
import com.nothomealone.resources.location_your_location_off_snackbar
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.PersistentBottomSheet
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberPersistentSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Docs/location/design/redesign.html B: the one map, [LocationMapContent] wired to [viewModel], with "Sharing may stop"
 * over it. While it is in view the map's members are watched ([LocationMapViewModel.mapShown]). It opens with
 * [placeId]'s card, saying the place was just added when [placeAdded], and with Your location open when
 * [yourLocationOpen]. A card's History pushes the member's history; Add place the search (B.5), and a long-press on the
 * map the new place at that spot (B.6). Check in (design 5.1) opens its sheet, wired to [checkInViewModel]; once sent,
 * the sheet closes and the map says so.
 */
@Composable
fun LocationMap(
    navigator: ShellNavigator,
    placeId: String?,
    placeAdded: Boolean,
    yourLocationOpen: Boolean,
    viewModel: LocationMapViewModel = koinViewModel(key = "location-map"),
    checkInViewModel: CheckInViewModel = koinViewModel(key = "location-check-in"),
    clock: Clock = koinInject(),
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val checkIn by checkInViewModel.uiState.collectAsStateWithLifecycle()
    val checkInSheet = rememberBottomSheetState()
    val snackbar = rememberSnackbarHostState()
    val yourLocationState = rememberYourLocationState()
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
                onOpenPlace = viewModel::openPlace,
                onOpenHistory = { navigator.push(LocationHistoryRoute(it)) },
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
                onNewPlaceAt = { at -> navigator.push(LocationNewPlaceRoute(latitude = at.latitude, longitude = at.longitude)) },
            ),
        slots =
            LocationMapSlots(
                capsule = { onClick, modifier -> YourLocationCapsule(onClick = onClick, modifier = modifier) },
                yourLocation = { onClose, _ -> YourLocationSheet(navigator = navigator, state = yourLocationState, onClose = onClose) },
                yourLocationNotices = { open, onTurnedOff, mapSnackbar ->
                    YourLocationNotices(
                        navigator = navigator,
                        state = yourLocationState,
                        open = open,
                        closedSnackbar = mapSnackbar,
                        onTurnedOff = onTurnedOff,
                    )
                },
                places = { modifier ->
                    PlacesSheetList(
                        onPlaceChosen = viewModel::openPlace,
                        onAddPlace = { navigator.push(LocationAddPlaceRoute()) },
                        modifier = modifier,
                    )
                },
                placeCard = {
                    id,
                    modifier,
                    ->
                    PlaceCard(placeId = id, navigator = navigator, onClose = { viewModel.openPlace(null) }, modifier = modifier)
                },
            ),
        placeId = placeId,
        placeAdded = placeAdded,
        yourLocationOpen = yourLocationOpen,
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

/** What the map's controls do: [LocationMap] wires them; tests pass only those they follow. */
internal class LocationMapActions(
    /** Pull to refresh and "Try again" on the list. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    /** A person tapped in the list, a chip or on the map; null closes their card. */
    val onSelect: (memberId: String?) -> Unit = {},
    /** A place chosen in the Places list, or "Alerts" on a person's card; null closes its card. */
    val onOpenPlace: (placeId: String?) -> Unit = {},
    val onOpenHistory: (memberId: String) -> Unit = {},
    /** "Locate now" or "Locate again" on a person's card. */
    val onLocate: (memberId: String) -> Unit = {},
    /** Check in, the floating button; null hides it, as for a member without edit. */
    val onCheckIn: (() -> Unit)? = null,
    /** A long-press on the map, for a member with edit: a new place at that spot (B.6). */
    val onNewPlaceAt: (LatLng) -> Unit = {},
)

/**
 * What the map hosts from the other parts of Location, each wired to its own view model in the app: the capsule
 * (B.1), Your location's content (B.3), the Places list (B.4) with bounded height, and a place's card (B.4), as tall
 * as its content.
 */
internal class LocationMapSlots(
    val capsule: @Composable (onClick: () -> Unit, modifier: Modifier) -> Unit = { _, _ -> },
    /** Your location's content in its sheet; its Off callback is for a stand-in, as the app's notices call it instead. */
    val yourLocation: @Composable (onClose: () -> Unit, onTurnedOff: (undo: () -> Unit) -> Unit) -> Unit = { _, _ -> },
    /**
     * Your location's notices, followed while the map shows, whether its sheet is open or not, so one coming once it
     * closed still acts: Off calls the callback given, and a failure while closed shows over the snackbar given, the map's.
     */
    val yourLocationNotices: @Composable (
        open: Boolean,
        onTurnedOff: (undo: () -> Unit) -> Unit,
        snackbar: SnackbarHostState,
    ) -> Unit = { _, _, _ -> },
    val places: @Composable (modifier: Modifier) -> Unit = {},
    val placeCard: @Composable (placeId: String, modifier: Modifier) -> Unit = { _, _ -> },
)

/**
 * B.1: the family map filling the screen with the sheet floating over it, at its lowest stop by default, [initialStop]
 * in tests, with [placeId]'s card open from the start, once, and "Grandma's added." said once its name is in when
 * [placeAdded]. The capsule stands at the map's top left and opens Your location, a tall sheet over a scrim, open from
 * the start with [yourLocationOpen]; the map buttons stand at its top right, and Check in just above the sheet, hidden at
 * the top stop and while a card is open. The sheet's head switches between People and Places ([initialList] in tests):
 * People is a row of chips at the lowest stop and the Family list above it; Places the family's places. A person's or
 * a place's card takes the sheet's place, opens at the middle stop and goes back to the stop it came from as it closes;
 * the camera follows the person, or frames the place. The map has its own states (2.5, and 4.2 as it fails to load) and
 * the list its own (2.3, 11.1, 11.7), so either shows while the other can't. Turning your location off in Your location
 * closes it and says so with Undo, over the sheet, as [snackbar]'s other snackbars; [banner] stands above the map.
 */
@Composable
internal fun LocationMapContent(
    uiState: LocationMapUiState,
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    now: Instant,
    renderers: FamilyMapRenderers,
    actions: LocationMapActions,
    slots: LocationMapSlots,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    initialStop: SheetStop = SheetStop.Lowest,
    initialList: SheetList = SheetList.People,
    placeId: String? = null,
    placeAdded: Boolean = false,
    yourLocationOpen: Boolean = false,
    banner: @Composable () -> Unit = {},
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    val scope = rememberCoroutineScope()
    // The route's place opens once; its card stays open as the map comes back.
    var placeShown by rememberSaveable { mutableStateOf(false) }
    val latestState by rememberUpdatedState(uiState)
    LaunchedEffect(placeId) {
        if (placeShown || placeId == null) return@LaunchedEffect
        placeShown = true
        actions.onOpenPlace(placeId)
        if (placeAdded) {
            val name = snapshotFlow { latestState.place(placeId)?.name }.filterNotNull().first()
            snackbar.show(getString(Res.string.location_places_added, name))
        }
    }
    val yourLocation =
        rememberBottomSheetState(if (yourLocationOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden, fullHeight = true)
    val openYourLocation: () -> Unit = { scope.launch { yourLocation.show() } }
    val closeYourLocation: () -> Unit = { scope.launch { yourLocation.hide() } }
    val turnedOff: (undo: () -> Unit) -> Unit = { undo ->
        closeYourLocation()
        scope.launch {
            val said = snackbar.show(getString(Res.string.location_your_location_off_snackbar), getString(Res.string.location_sharing_undo))
            if (said == SnackbarResult.ActionPerformed) undo()
        }
    }
    var list by rememberSaveable { mutableStateOf(initialList) }
    // A place's card opens over the Places list, which it goes back to as it closes.
    LaunchedEffect(uiState.openPlaceId) { if (uiState.openPlaceId != null) list = SheetList.Places }
    Column(modifier = modifier.fillMaxSize()) {
        banner()
        BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val sheet = rememberPersistentSheetState(lowest = SHEET_LOWEST, middle = SHEET_MIDDLE, initialStop = initialStop)
            val cardOpen = uiState.selectedMemberId != null || uiState.openPlaceId != null
            CardStops(sheet, cardOpen)
            val camera = rememberMapCamera(uiState.selectedMemberId, uiState.openPlaceId)
            // The capsule covers the map's top, and the sheet its bottom, at most to its middle stop: above it the map is covered whole.
            val covered = PaddingValues(top = CAPSULE_SPACE, bottom = sheet.height.coerceAtMost(maxHeight * SHEET_MIDDLE))
            FamilyMapArea(
                map = map,
                canSetUpMap = canSetUpMap,
                onRetry = actions.onRetryMap,
                renderers = renderers,
                modifier = Modifier.fillMaxSize(),
                messagePadding = covered,
            ) { spec ->
                MembersMap(
                    spec = spec,
                    uiState = uiState,
                    now = now,
                    renderers = renderers,
                    focus = camera.focus(uiState),
                    covered = covered,
                    onLoadFailed = this::onLoadFailed,
                    onSelect = { memberId -> if (memberId == uiState.you?.member?.id) openYourLocation() else actions.onSelect(memberId) },
                    onLongPress = actions.onNewPlaceAt.takeIf { uiState.canEdit },
                )
            }
            slots.capsule(
                openYourLocation,
                Modifier
                    .align(Alignment.TopStart)
                    .padding(start = NhaSpacing.space3, top = NhaSpacing.space3, end = CAPSULE_END_SPACE),
            )
            MapButtons(
                onYourLocation = uiState.yourDot?.let { { camera.showYou() } },
                onShowEveryone = camera::showEveryone,
                modifier = Modifier.align(Alignment.TopEnd).padding(end = NhaSpacing.space3, top = NhaSpacing.space3),
            )
            val onCheckIn = actions.onCheckIn
            if (onCheckIn != null && sheet.targetStop != SheetStop.Top && !cardOpen) {
                // Above the snackbar while one shows, as B.3's "Off, with Undo" draws it.
                val snackbarSpace = if (snackbar.currentSnackbar != null) NhaSpacing.space16 else 0.dp
                CheckInFab(
                    onClick = onCheckIn,
                    modifier =
                        Modifier
                            .align(Alignment.BottomEnd)
                            .padding(end = NhaSpacing.space4, bottom = sheet.height + NhaSpacing.space4 + snackbarSpace),
                )
            }
            PersistentBottomSheet(state = sheet, modifier = Modifier.fillMaxSize().testTag("location-sheet")) {
                MapSheet(
                    uiState = uiState,
                    list = list,
                    onList = { list = it },
                    lowest = sheet.targetStop == SheetStop.Lowest,
                    now = now,
                    timeZone = timeZone,
                    actions = actions,
                    slots = slots,
                    onShareMyLocation = openYourLocation,
                )
            }
            // The sheet below already keeps clear of the navigation bar.
            SnackbarHost(
                state = snackbar,
                modifier =
                    Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = sheet.height)
                        .consumeWindowInsets(WindowInsets.navigationBars),
            )
        }
    }
    slots.yourLocationNotices(yourLocation.isVisible, turnedOff, snackbar)
    BottomSheet(state = yourLocation, onDismiss = {}, closeButton = false, scrollContent = false) {
        slots.yourLocation(closeYourLocation, turnedOff)
    }
}

/** The sheet's lowest stop, as B.1 draws it: the handle, the People | Places switch and one row of chips. */
private val SHEET_LOWEST = 160.dp

/** The sheet's middle stop: its share of the map. */
private const val SHEET_MIDDLE = 0.55f

/** The capsule's 56 dp and the margins around it, which the camera leaves clear at the map's top. */
private val CAPSULE_SPACE = NhaSpacing.space14 + NhaSpacing.space6

/** The room the capsule leaves at its right for the map buttons, as B.1's `max-width: calc(100% - 80px)`. */
private val CAPSULE_END_SPACE = NhaSpacing.space16 + NhaSpacing.space4
