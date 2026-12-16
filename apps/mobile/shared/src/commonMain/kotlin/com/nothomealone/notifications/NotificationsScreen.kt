package com.nothomealone.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_check_check
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.mobile_notifications_earlier
import com.nothomealone.resources.mobile_notifications_mark_all_read_failed
import com.nothomealone.resources.notifications_page_empty
import com.nothomealone.resources.notifications_page_empty_body
import com.nothomealone.resources.notifications_page_load_failed
import com.nothomealone.resources.notifications_page_load_more_failed
import com.nothomealone.resources.notifications_page_loading
import com.nothomealone.resources.notifications_page_mark_all_read
import com.nothomealone.resources.notifications_page_mark_read_failed
import com.nothomealone.resources.notifications_page_title
import com.nothomealone.resources.notifications_page_try_again
import com.nothomealone.resources.notifications_page_unread
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.datetime.TimeZone
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock
import kotlin.time.Instant

/** The Notifications list's route (design 3.2), which the bell pushes. */
@Serializable
data object NotificationsRoute

/**
 * The Notifications list (design 3.2), pushed over the tab by the bell: Unread, then Earlier, loading more as
 * it scrolls. Tapping a notification marks it read and opens its link; swiping marks it read, and the
 * top bar's check marks all read. Pull to refresh loads it again.
 */
@Composable
fun NotificationsScreen(
    navigator: ShellNavigator,
    repository: NotificationsRepository = koinInject(),
    now: () -> Instant = { Clock.System.now() },
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val model = remember(repository) { NotificationsListModel(repository) }
    val state by model.list.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    val shownAt = remember { now() }
    val actions = NotificationActions(model, navigator, snackbar, scope)
    Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        NotificationsTopBar(state = state, model = model, onBack = navigator::back, onMarkAllRead = actions::markAllRead)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = state,
                errorTitle = stringResource(Res.string.notifications_page_load_failed),
                onRetry = model::refresh,
                skeleton = { NotificationsSkeleton() },
                isEmpty = { it.notifications.isEmpty() },
                empty = { NoNotifications() },
                timeZone = timeZone,
            ) { list ->
                NotificationsList(list = list, model = model, actions = actions, now = shownAt, timeZone = timeZone)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** What the list's rows and buttons do, each telling the member when the server couldn't. */
private class NotificationActions(
    private val model: NotificationsListModel,
    private val navigator: ShellNavigator,
    private val snackbar: SnackbarHostState,
    private val scope: CoroutineScope,
) {
    fun open(notification: Notification) {
        markRead(notification)
        notification.link?.let(navigator::openLink)
    }

    fun markRead(notification: Notification) {
        // The server is told even when the link opened with it leaves this screen, and its scope, meanwhile.
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val marked = withContext(NonCancellable) { model.markRead(notification) }
            if (!marked) snackbar.show(getString(Res.string.notifications_page_mark_read_failed))
        }
    }

    fun markAllRead(list: NotificationList) {
        scope.launch {
            if (!model.markAllRead(list)) snackbar.show(getString(Res.string.mobile_notifications_mark_all_read_failed))
        }
    }
}

@Composable
private fun NotificationsTopBar(
    state: LoadState<NotificationList>,
    model: NotificationsListModel,
    onBack: () -> Unit,
    onMarkAllRead: (NotificationList) -> Unit,
) {
    val list = (state as? LoadState.Content)?.data
    TopBar(
        title = stringResource(Res.string.notifications_page_title),
        navigation = { TopBarBackButton(onClick = onBack) },
        actions = {
            if (list != null && list.notifications.any { !model.isRead(it) }) {
                IconButton(
                    icon = Res.drawable.ic_check_check,
                    contentDescription = stringResource(Res.string.notifications_page_mark_all_read),
                    onClick = { onMarkAllRead(list) },
                )
            }
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun NotificationsList(
    list: NotificationList,
    model: NotificationsListModel,
    actions: NotificationActions,
    now: Instant,
    timeZone: TimeZone,
) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val (unread, earlier) = model.sections(list)
    PullToRefresh(
        refreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                try {
                    model.refresh()
                } finally {
                    refreshing = false
                }
            }
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = WindowInsets.navigationBars.asPaddingValues()) {
            val row: @Composable (Notification) -> Unit = { notification ->
                NotificationRow(
                    notification = notification,
                    read = model.isRead(notification),
                    now = now,
                    timeZone = timeZone,
                    onOpen = { actions.open(notification) },
                    onMarkRead = { actions.markRead(notification) },
                )
            }
            section(
                key = "unread",
                title = { SectionTitle(Res.string.notifications_page_unread, count = unread.size) },
                rows = unread,
                row = row,
            )
            section(key = "earlier", title = { SectionTitle(Res.string.mobile_notifications_earlier) }, rows = earlier, row = row)
            if (list.hasOlder) item(key = "older") { OlderNotifications(list, model) }
        }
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

@Composable
private fun SectionTitle(
    title: StringResource,
    count: Int? = null,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = NhaSpacing.space4,
                    vertical = NhaSpacing.space2,
                ).semantics(mergeDescendants = true) {
                    heading()
                },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = stringResource(title), style = NhaTheme.typography.overline, color = NhaTheme.colors.subtleForeground)
        if (count != null) Count(count = count)
    }
}

/** The list's end: it loads the next page as it comes into view, or says the last one failed, with "Try again". */
@Composable
private fun OlderNotifications(
    list: NotificationList,
    model: NotificationsListModel,
) {
    val scope = rememberCoroutineScope()
    Column(
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        if (list.olderFailed) {
            Text(
                text = stringResource(Res.string.notifications_page_load_more_failed),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            Button(
                text = stringResource(Res.string.notifications_page_try_again),
                onClick = { scope.launch { model.loadMore(list) } },
                variant = ButtonVariant.Secondary,
                enabled = !model.loadingMore,
                leadingIcon = Res.drawable.ic_rotate_cw,
            )
        } else {
            LaunchedEffect(list.nextCursor) { model.loadMore(list) }
            Spinner()
        }
    }
}

@Composable
private fun NoNotifications() {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_bell,
            title = stringResource(Res.string.notifications_page_empty),
            text = stringResource(Res.string.notifications_page_empty_body),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** Rows shaped like the list's, while it first loads (design 11.1). */
@Composable
private fun NotificationsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.notifications_page_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            repeat(SKELETON_ROWS) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                    Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                    Skeleton(modifier = Modifier.fillMaxWidth(BODY_WIDTH).height(NhaSpacing.space3))
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 4
private const val TITLE_WIDTH = 0.6f
private const val BODY_WIDTH = 0.85f
