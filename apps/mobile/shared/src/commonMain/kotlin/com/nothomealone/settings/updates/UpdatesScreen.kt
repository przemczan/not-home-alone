package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.KeepScreenOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_server_updates
import com.nothomealone.resources.common_settings_updates_mobile_not_loaded
import com.nothomealone.resources.ic_server
import com.nothomealone.settings.PhoneClock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.rememberCopying
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Server updates, pushed from Settings and About: [UpdatesContent] wired to [viewModel]. A run is followed while the screen
 * is started, so leaving it, or the app, stops asking the server; the run goes on on the server, and coming back follows it
 * from where it is. No live event says the overview changed, so coming back loads it again.
 */
@Composable
fun UpdatesScreen(
    navigator: ShellNavigator,
    viewModel: UpdatesViewModel = koinViewModel(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current

    LaunchedEffect(viewModel, lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) { viewModel.followRuns() }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    UpdatesContent(
        uiState = uiState,
        actions =
            UpdatesActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onCheckNow = viewModel::checkNow,
                onOpenLink = { url -> browserLauncher.openInTab(url) },
                onInstall = viewModel::install,
                onSwitchBranch = viewModel::switchBranch,
                onIncludeBetas = viewModel::setIncludeBetas,
                onFollowAgain = viewModel::followAgain,
                onDone = viewModel::done,
            ),
    )
}

/** What the screen's controls do: [UpdatesScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class UpdatesActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onCheckNow: () -> Unit = {},
    /** The release notes, a commit or the docs on GitHub, in a Custom Tab. */
    val onOpenLink: (String) -> Unit = {},
    val onInstall: () -> Unit = {},
    val onSwitchBranch: (String) -> Unit = {},
    val onIncludeBetas: (Boolean) -> Unit = {},
    /** "Try again" once following a run failed. */
    val onFollowAgain: () -> Unit = {},
    /** "Done" once a run that didn't work ended. */
    val onDone: () -> Unit = {},
)

/** What is open in the dock's panel. */
internal enum class OpenedUpdates { Options, Notes, LastUpdate, Branches, PullImage, SwitchOn, ByHand }

/**
 * Server updates as drawn from [uiState]: the version it is about in large, what comes next, and the rest under it. While a
 * run goes on, its steps take their place and the screen stays on.
 */
@Composable
internal fun UpdatesContent(
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    clock: PhoneClock = PhoneClock(),
) {
    val overview = (uiState.overview as? LoadState.Content)?.data
    val page = overview?.let { uiState.page(it) }
    val recovering = rememberCopying(UPDATE_RECOVER)
    // One panel over another, as the release notes over the options: closing one shows the one before it.
    var opened by remember { mutableStateOf(emptyList<OpenedUpdates>()) }
    val open = { panel: OpenedUpdates -> opened = listOf(panel) }
    val opensPanels = page is UpdatesPage.Resting || page is UpdatesPage.Ended
    // A panel left open as a run starts mustn't come back over how it ended.
    LaunchedEffect(opensPanels) { if (!opensPanels) opened = emptyList() }
    if (page is UpdatesPage.Working) KeepScreenOn()
    ScreenLayout(
        title = stringResource(Res.string.accounts_settings_mobile_server_updates),
        status = updatesStatus(uiState, page, clock),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                panel =
                    if (overview != null && opensPanels) {
                        openedPanel(
                            opened = opened.lastOrNull(),
                            overview = overview,
                            uiState = uiState,
                            actions = actions,
                            clock = clock,
                            onOpenFromOptions = { opened = listOf(OpenedUpdates.Options, it) },
                            onClose = { opened = opened.dropLast(1) },
                        )
                    } else {
                        null
                    },
            ) {
                UpdatesDockRow(uiState, page, recovering, actions, onOpen = open, onCloseAll = { opened = emptyList() })
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val loaded = uiState.overview) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_server,
                        title = stringResource(Res.string.common_settings_updates_mobile_not_loaded),
                        text = stringResource(loadErrorReason(loaded.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    UpdatesPageContent(
                        uiState = uiState,
                        overview = loaded.data,
                        page = uiState.page(loaded.data),
                        recovering = recovering,
                        actions = actions,
                        clock = clock,
                        padding = padding,
                        onOpen = open,
                    )
                }
            }
        }
    }
}
