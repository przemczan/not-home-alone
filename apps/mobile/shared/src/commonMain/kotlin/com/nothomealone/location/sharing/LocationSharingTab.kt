package com.nothomealone.location.sharing

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.setup.SharingMayStopCard
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.location_phone_sharing_shared_device
import com.nothomealone.resources.location_sharing_errors_child_without_control
import com.nothomealone.resources.location_sharing_errors_member_not_allowed
import com.nothomealone.resources.location_sharing_history_deleted
import com.nothomealone.resources.location_sharing_load_failed
import com.nothomealone.resources.location_sharing_stopped_toast
import com.nothomealone.resources.location_sharing_undo
import com.nothomealone.resources.location_tabs_sharing
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/** Design 3: the member's own sharing, Location's Sharing tab, drawn here under the tabs. */
@Composable
fun LocationSharingTab(
    navigator: ShellNavigator,
    modifier: Modifier = Modifier,
) {
    LocationSharing(navigator = navigator, modifier = modifier)
}

/**
 * The same sharing pushed with a top bar of its own, for a link to `/location/sharing`, such as the ongoing
 * notification's: Location's root is only ever a tab root, so the link can't push it on its Sharing tab.
 */
@Composable
fun LocationSharingScreen(navigator: ShellNavigator) {
    Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.location_tabs_sharing),
            navigation = { TopBarBackButton(onClick = navigator::back) },
            modifier = Modifier.fillMaxWidth(),
        )
        LocationSharing(navigator = navigator, modifier = Modifier.weight(1f).fillMaxWidth())
    }
}

/**
 * [LocationSharingContent] wired to [viewModel]: its notices close the sheets and show as snackbars, and once the
 * server accepts that the member's sharing goes on, [switchedOn] starts it from here, where its steps may push.
 * [mayStop] ("Sharing may stop") stands above it.
 */
@Composable
internal fun LocationSharing(
    navigator: ShellNavigator,
    modifier: Modifier = Modifier,
    viewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    switchedOn: SharingSwitchedOn = koinInject(),
    mayStop: @Composable () -> Unit = { SharingMayStopCard() },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val pauseSheet = rememberBottomSheetState()
    val shareSheet = rememberBottomSheetState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                SharingNotice.SwitchedOn -> {
                    switchedOn.switchedOn(navigator)
                }

                SharingNotice.Paused -> {
                    launch { pauseSheet.hide() }
                }

                SharingNotice.SharedForAWhile -> {
                    launch { shareSheet.hide() }
                }

                is SharingNotice.Stopped -> {
                    launch {
                        val undone =
                            snackbar.show(
                                getString(Res.string.location_sharing_stopped_toast),
                                getString(Res.string.location_sharing_undo),
                            )
                        if (undone == SnackbarResult.ActionPerformed) viewModel.onUndoStop(notice.pausedBefore)
                    }
                }

                SharingNotice.HistoryDeleted -> {
                    launch { snackbar.show(getString(Res.string.location_sharing_history_deleted)) }
                }

                is SharingNotice.Failed -> {
                    launch { snackbar.show(getString(failureText(notice.cause))) }
                }
            }
        }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }

    LocationSharingContent(
        uiState = uiState,
        snackbar = snackbar,
        pauseSheet = pauseSheet,
        shareSheet = shareSheet,
        actions =
            LocationSharingActions(
                onRefresh = viewModel::refresh,
                onShareWith = viewModel::onShareWith,
                onCheckInRecipient = viewModel::onCheckInRecipient,
                onPause = viewModel::onPause,
                onResume = viewModel::onResume,
                onStop = viewModel::onStop,
                onShareAgain = viewModel::onShareAgain,
                onShareForAWhile = viewModel::onShareForAWhile,
                onEndTemporaryShare = viewModel::onEndTemporaryShare,
                onDeleteHistory = viewModel::onDeleteHistory,
                onDeleteHistoryConfirmed = viewModel::onDeleteHistoryConfirmed,
                onDeleteHistoryDismissed = viewModel::onDeleteHistoryDismissed,
            ),
        modifier = modifier,
        topCard = mayStop,
    )
}

/**
 * Why a change couldn't be saved, as the web's sharing page says it, a shared device being this phone; anything
 * but the server's answer is the connection.
 */
private fun failureText(cause: Exception): StringResource {
    val problem = (cause as? ApiProblemException)?.problem ?: return Res.string.common_server_unreachable
    return when (problem.type) {
        SHARED_DEVICE_PROBLEM -> Res.string.location_phone_sharing_shared_device
        MEMBER_NOT_ALLOWED_PROBLEM -> Res.string.location_sharing_errors_member_not_allowed
        CHILD_WITHOUT_CONTROL_PROBLEM -> Res.string.location_sharing_errors_child_without_control
        else -> Res.string.common_errors_generic
    }
}

/** What the tab's controls do: [LocationSharing] wires them to the ViewModel; tests pass only those they follow. */
internal class LocationSharingActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onShareWith: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onCheckInRecipient: (memberId: String, picked: Boolean) -> Unit = { _, _ -> },
    val onPause: (PauseLength, LocalTime) -> Unit = { _, _ -> },
    val onResume: () -> Unit = {},
    val onStop: () -> Unit = {},
    val onShareAgain: () -> Unit = {},
    val onShareForAWhile: (memberIds: List<String>, ShareLength, LocalTime) -> Unit = { _, _, _ -> },
    val onEndTemporaryShare: (shareId: String) -> Unit = {},
    val onDeleteHistory: () -> Unit = {},
    val onDeleteHistoryConfirmed: () -> Unit = {},
    val onDeleteHistoryDismissed: () -> Unit = {},
)

/**
 * The member's sharing as drawn from [uiState] (design 3 on a phone): [topCard] ("Sharing may stop") above, the status
 * with its pause, stop or resume, whom they share with, "Share for a while", check-ins and their history, each as
 * far as the member may change it; over them the pause and share-for-a-while sheets and the delete confirm.
 */
@Composable
internal fun LocationSharingContent(
    uiState: LocationSharingUiState,
    actions: LocationSharingActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    pauseSheet: BottomSheetState = rememberBottomSheetState(),
    shareSheet: BottomSheetState = rememberBottomSheetState(),
    timeZone: TimeZone = deviceTimeZone(),
    topCard: @Composable () -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    Column(modifier = modifier.fillMaxSize()) {
        topCard()
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.sharing,
                errorTitle = stringResource(Res.string.location_sharing_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { SharingSkeleton() },
                timeZone = timeZone,
            ) { sharing ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    SharingCards(
                        sharing = sharing,
                        busy = uiState.busy,
                        timeZone = timeZone,
                        actions = actions,
                        onOpenPause = { scope.launch { pauseSheet.expand() } },
                        onOpenShareForAWhile = { scope.launch { shareSheet.expand() } },
                    )
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    (uiState.sharing as? LoadState.Content)?.data?.let { sharing ->
        PauseSheet(
            state = pauseSheet,
            sharing = sharing,
            busy = uiState.busy,
            timeZone = timeZone,
            snackbar = snackbar,
            onPause = actions.onPause,
        )
        ShareForAWhileSheet(
            state = shareSheet,
            sharing = sharing,
            busy = uiState.busy,
            timeZone = timeZone,
            snackbar = snackbar,
            onShare = actions.onShareForAWhile,
        )
    }
    DeleteHistoryDialog(
        visible = uiState.askingToDeleteHistory,
        busy = uiState.busy,
        onConfirm = actions.onDeleteHistoryConfirmed,
        onDismiss = actions.onDeleteHistoryDismissed,
    )
}

/** The tab's cards, in the design's order. */
@Composable
private fun SharingCards(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    actions: LocationSharingActions,
    onOpenPause: () -> Unit,
    onOpenShareForAWhile: () -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag("location-sharing"),
        contentPadding =
            PaddingValues(
                start = NhaSpacing.space4,
                top = NhaSpacing.space4,
                end = NhaSpacing.space4,
                bottom = NhaSpacing.space4 + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
            ),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        item(key = "status") {
            StatusCard(
                sharing = sharing,
                busy = busy,
                timeZone = timeZone,
                onPause = onOpenPause,
                onResume = actions.onResume,
                onStop = actions.onStop,
                onShareAgain = actions.onShareAgain,
            )
        }
        if (sharing.canEdit && sharing.childWithControl) item(key = "control") { ControlInfo() }
        if (sharing.canEdit) item(key = "who-sees-you") { WhoSeesYouCard(sharing, busy, actions.onShareWith) }
        if (sharing.canEdit && !sharing.childWithoutControl) {
            item(key = "for-a-while") {
                TemporarySharesCard(sharing, busy, timeZone, actions.onEndTemporaryShare, onOpenShareForAWhile)
            }
        }
        if (sharing.canEdit) item(key = "check-ins") { CheckInsCard(sharing, busy, actions.onCheckInRecipient) }
        item(key = "history") { HistoryCard(sharing.settings.historyDays, actions.onDeleteHistory) }
    }
}

/** Card-shaped blocks while the sharing first loads (design 11.1). */
@Composable
private fun SharingSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.location_tabs_sharing)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(STATUS_HEIGHT))
            Skeleton(modifier = Modifier.fillMaxWidth().height(CARD_HEIGHT))
            Skeleton(modifier = Modifier.fillMaxWidth().height(CARD_HEIGHT))
        }
    }
}

private val STATUS_HEIGHT = NhaSpacing.space24
private val CARD_HEIGHT = NhaSpacing.space24 * 2

private const val SHARED_DEVICE_PROBLEM = "/problems/shared-device"
private const val MEMBER_NOT_ALLOWED_PROBLEM = "/problems/location-member-not-allowed"
private const val CHILD_WITHOUT_CONTROL_PROBLEM = "/problems/child-without-control"
