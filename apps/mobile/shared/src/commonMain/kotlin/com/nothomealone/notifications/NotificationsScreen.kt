package com.nothomealone.notifications

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.mobile_notifications_earlier
import com.nothomealone.resources.mobile_notifications_empty_text
import com.nothomealone.resources.mobile_notifications_getting
import com.nothomealone.resources.mobile_notifications_load_failed_title
import com.nothomealone.resources.mobile_notifications_mark_all_read_failed
import com.nothomealone.resources.mobile_notifications_new
import com.nothomealone.resources.mobile_notifications_offline
import com.nothomealone.resources.mobile_notifications_older_failed
import com.nothomealone.resources.mobile_notifications_settings
import com.nothomealone.resources.mobile_shell_more_nothing_new
import com.nothomealone.resources.mobile_shell_more_waiting
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.notifications_page_empty
import com.nothomealone.resources.notifications_page_mark_all_read
import com.nothomealone.resources.notifications_page_mark_read_failed
import com.nothomealone.resources.notifications_page_title
import com.nothomealone.settings.NotificationSettingsRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.Offline
import com.nothomealone.states.OfflineState
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.components.ROWS_WITHOUT_COUNTS
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.datetime.TimeZone
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock
import kotlin.time.Instant

/** The Notifications list's route, which Today and More push. */
@Serializable
data object NotificationsRoute

/**
 * The Notifications list, pushed over the tab: New, then Earlier, loading more as it scrolls.
 * Tapping a notification marks it read and opens its link, or its whole text when it has none; swiping it right
 * marks it read, and the dock marks all read. Pull to refresh loads it again.
 */
@Composable
fun NotificationsScreen(
    navigator: ShellNavigator,
    repository: NotificationsRepository = koinInject(),
    membersRepository: MembersRepository = koinInject(),
    offlineState: OfflineState = koinInject(),
    now: () -> Instant = { Clock.System.now() },
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val model = remember(repository) { NotificationsListModel(repository) }
    val state by model.list.collectAsStateWithLifecycle(LoadState.Loading)
    val members by membersRepository.members.collectAsStateWithLifecycle(LoadState.Loading)
    val unreadOnServer by repository.count.collectAsStateWithLifecycle(0)
    val offline by remember(offlineState) { offlineState.offline }.collectAsStateWithLifecycle(null)
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    val shownAt = remember { now() }
    val pull = remember(model, scope) { Refresh(scope, model) }
    val retry = remember(model, scope) { Refresh(scope, model) }
    var panel by remember { mutableStateOf<OpenPanel?>(null) }
    val actions = NotificationActions(model, navigator, snackbar, scope, onShowText = { id, text -> panel = OpenPanel.Text(id, text) })
    val new = (state as? LoadState.Content)?.let { model.newCount(it.data, unreadOnServer) } ?: 0
    ScreenLayout(
        title = stringResource(Res.string.notifications_page_title),
        status = statusOf(state, new, offline, timeZone),
        onBack = navigator::back,
        dock = { dock ->
            NotificationsDock(
                dock = dock,
                state = state,
                new = new,
                offline = offline != null,
                retry = retry,
                snackbar = snackbar,
                panel = panel,
                onPanel = { panel = it },
                onMarkAllRead = actions::markAllRead,
                onOpenSettings = { navigator.push(NotificationSettingsRoute()) },
            )
        },
    ) { padding ->
        PullToRefresh(
            refreshing = pull.running,
            onRefresh = pull::run,
            enabled = state !is LoadState.Loading,
            modifier = Modifier.fillMaxSize(),
        ) {
            NotificationsBody(
                state = state,
                new = new,
                model = model,
                members = (members as? LoadState.Content)?.data.orEmpty(),
                actions = actions,
                timeOf = { recentTime(it, shownAt, timeZone, timeOfDay = false) },
                padding = padding,
            )
        }
    }
}

/** Loading the list again, once at a time, and whether it is [running]. */
@Stable
private class Refresh(
    private val scope: CoroutineScope,
    private val model: NotificationsListModel,
) {
    var running by mutableStateOf(false)
        private set

    fun run() {
        if (running) return
        running = true
        scope.launch {
            try {
                model.refresh()
            } finally {
                running = false
            }
        }
    }
}

/**
 * What the list's rows and buttons do, each telling the member when the server couldn't. The server is told
 * even when the member leaves this screen, and so its [scope], meanwhile.
 */
private class NotificationActions(
    private val model: NotificationsListModel,
    private val navigator: ShellNavigator,
    private val snackbar: SnackbarHostState,
    private val scope: CoroutineScope,
    private val onShowText: (id: String, text: NotificationText) -> Unit,
) {
    /** Opens [notification]'s link, or its [text], which its row cuts, when it has none. */
    fun open(
        notification: Notification,
        text: NotificationText?,
    ) {
        markRead(notification)
        val link = notification.link
        when {
            link != null -> navigator.openLink(link)
            text != null -> onShowText(notification.id, text)
        }
    }

    fun markRead(notification: Notification) {
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val marked = withContext(NonCancellable) { model.markRead(notification) }
            if (!marked) snackbar.show(getString(Res.string.notifications_page_mark_read_failed))
        }
    }

    fun markAllRead(list: NotificationList) {
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val marked = withContext(NonCancellable) { model.markAllRead(list) }
            if (!marked) snackbar.show(getString(Res.string.mobile_notifications_mark_all_read_failed))
        }
    }
}

/** The status line: offline, loading, couldn't load, else how many are [new]. */
@Composable
private fun statusOf(
    state: LoadState<NotificationList>,
    new: Int,
    offline: Offline?,
    timeZone: TimeZone,
): ScreenStatus {
    val content = state as? LoadState.Content
    return when {
        offline != null -> offlineStatus(asOf = content?.let { clockTime(offline.since ?: it.loadedAt, timeZone) })
        state is LoadState.Error -> couldNotLoadStatus()
        content == null -> gettingStatus(Res.string.mobile_notifications_getting)
        content.staleError != null -> couldNotLoadStatus(asOf = clockTime(content.loadedAt, timeZone))
        new > 0 -> ScreenStatus(pluralStringResource(Res.plurals.mobile_shell_more_waiting, new, new), StatusDot.New)
        else -> ScreenStatus(stringResource(Res.string.mobile_shell_more_nothing_new))
    }
}

@Composable
private fun NotificationsBody(
    state: LoadState<NotificationList>,
    new: Int,
    model: NotificationsListModel,
    members: List<Member>,
    actions: NotificationActions,
    timeOf: @Composable (Instant) -> String,
    padding: PaddingValues,
) {
    when (state) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            Message(
                title = stringResource(Res.string.mobile_notifications_load_failed_title),
                text = stringResource(loadErrorReason(state.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (state.data.notifications.isEmpty()) {
                Message(
                    title = stringResource(Res.string.notifications_page_empty),
                    text = stringResource(Res.string.mobile_notifications_empty_text),
                    padding = padding,
                )
            } else {
                Notifications(
                    list = state.data,
                    // After a failed refresh the dock's "Try again" loads the rest too.
                    mayLoadOlder = state.staleError == null,
                    new = new,
                    model = model,
                    padding = padding,
                ) { notification ->
                    NotificationRow(
                        notification = notification,
                        read = model.isRead(notification),
                        members = members,
                        time = timeOf(notification.createdAt),
                        onOpen = { text -> actions.open(notification, text) },
                        onMarkRead = { actions.markRead(notification) },
                    )
                }
            }
        }
    }
}

/** What stands in the list's place. It scrolls, so it can be pulled to refresh. */
@Composable
private fun Message(
    title: String,
    text: String,
    padding: PaddingValues,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        EmptyMessage(icon = Res.drawable.ic_bell, title = title, text = text)
    }
}

@Composable
private fun Notifications(
    list: NotificationList,
    mayLoadOlder: Boolean,
    new: Int,
    model: NotificationsListModel,
    padding: PaddingValues,
    row: @Composable (Notification) -> Unit,
) {
    val (unread, earlier) = model.sections(list)
    val counted = list.notifications.size > ROWS_WITHOUT_COUNTS
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
        section(
            key = "new",
            title = { SectionTitle(stringResource(Res.string.mobile_notifications_new), count = new.takeIf { counted }) },
            rows = unread,
            row = row,
        )
        section(
            key = "earlier",
            title = {
                SectionTitle(
                    title = stringResource(Res.string.mobile_notifications_earlier),
                    // How many there are is known only once all have loaded.
                    count = earlier.size.takeIf { counted && !list.hasOlder },
                )
            },
            rows = earlier,
            row = row,
        )
        if (list.hasOlder && mayLoadOlder) item(key = "older") { OlderNotifications(list, model) }
    }
}

private fun LazyListScope.section(
    key: String,
    title: @Composable () -> Unit,
    rows: List<Notification>,
    row: @Composable (Notification) -> Unit,
) {
    if (rows.isEmpty()) return
    item(key = key) { title() }
    items(rows, key = { it.id }) { row(it) }
}

/** The list's end: it loads the next page as it comes into view, or says the last one failed and tries it again on a tap. */
@Composable
private fun OlderNotifications(
    list: NotificationList,
    model: NotificationsListModel,
) {
    val scope = rememberCoroutineScope()
    if (list.olderFailed && !model.loadingMore) {
        ScreenRow(
            title = stringResource(Res.string.mobile_notifications_older_failed),
            supporting = stringResource(Res.string.mobile_states_try_again),
            lead = { LeadTile(Res.drawable.ic_refresh_cw) },
            onClick = { scope.launch { model.loadMore(list) } },
        )
    } else {
        if (!list.olderFailed) LaunchedEffect(list.nextCursor) { model.loadMore(list) }
        PartLoading()
    }
}

private sealed interface OpenPanel {
    data object Options : OpenPanel

    /** The whole text of a notification that opens nothing else. */
    data class Text(
        val id: String,
        val text: NotificationText,
    ) : OpenPanel
}

@Composable
private fun NotificationsDock(
    dock: DockState,
    state: LoadState<NotificationList>,
    new: Int,
    offline: Boolean,
    retry: Refresh,
    snackbar: SnackbarHostState,
    panel: OpenPanel?,
    onPanel: (OpenPanel?) -> Unit,
    onMarkAllRead: (NotificationList) -> Unit,
    onOpenSettings: () -> Unit,
) {
    val content = state as? LoadState.Content
    val couldNotRefresh = content?.staleError != null && !offline
    Dock(
        state = dock,
        panel = screenPanel { panel?.let { dockPanelOf(it, onOpenSettings, onClose = { onPanel(null) }) } },
        nextStep =
            if (couldNotRefresh && !retry.running) {
                DockNextStep(stringResource(Res.string.mobile_states_try_again), Res.drawable.ic_refresh_cw, retry::run)
            } else {
                null
            },
        snackbar = snackbar,
    ) {
        val onOptions = { onPanel(OpenPanel.Options) }
        when {
            // Trying again shows the list as loading, while the button that started it says it is busy.
            state is LoadState.Error || (content == null && retry.running) -> {
                DockTryAgainRow(onClick = retry::run, onOptions = onOptions, busy = retry.running)
            }

            content == null || new > 0 -> {
                DockButtonRow(
                    text =
                        stringResource(
                            if (offline) Res.string.mobile_notifications_offline else Res.string.notifications_page_mark_all_read,
                        ),
                    onClick = { content?.let { onMarkAllRead(it.data) } },
                    icon = Res.drawable.ic_check.takeUnless { offline },
                    onOptions = onOptions,
                    enabled = content != null && !offline,
                    main = false,
                )
            }

            // The settings are the only option, so there are no dots beside them.
            else -> {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_notifications_settings),
                    onClick = onOpenSettings,
                    icon = SettingsIcon,
                    main = false,
                )
            }
        }
    }
}

@Composable
private fun dockPanelOf(
    panel: OpenPanel,
    onOpenSettings: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    when (panel) {
        OpenPanel.Options -> {
            val title = stringResource(Res.string.notifications_page_title)
            DockPanel(key = "notifications-options", title = title, onClose = onClose) {
                PanelTitle(title)
                OptionRow(
                    text = stringResource(Res.string.mobile_notifications_settings),
                    icon = SettingsIcon,
                    onClick = closeThen(onOpenSettings),
                )
            }
        }

        is OpenPanel.Text -> {
            DockPanel(key = panel.id, title = panel.text.title, onClose = onClose) {
                PanelTitle(panel.text.title)
                panel.text.body?.let { PanelText(it) }
            }
        }
    }

private val SettingsIcon: DrawableResource = Res.drawable.ic_settings
