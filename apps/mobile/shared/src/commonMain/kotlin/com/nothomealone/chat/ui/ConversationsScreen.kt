package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.conversationRowsOf
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_list_empty
import com.nothomealone.resources.chat_list_empty_description
import com.nothomealone.resources.chat_list_empty_view_only
import com.nothomealone.resources.chat_list_load_failed
import com.nothomealone.resources.chat_list_loading
import com.nothomealone.resources.chat_list_new_conversation
import com.nothomealone.resources.chat_list_title
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/**
 * Design 7.1, the Chat tab's root: [ConversationsContent] wired to [viewModel], its failures shown as
 * snackbars, and a conversation made or opened here pushed at once.
 */
@Composable
internal fun ConversationsScreen(
    navigator: ShellNavigator,
    viewModel: ConversationsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.opened.collect { navigator.push(ConversationRoute(it)) } }
    ConversationsContent(
        uiState = uiState,
        // Read on each recomposition, which a change to the list brings, so "Yesterday" moves on with the day.
        now = viewModel.now(),
        snackbar = snackbar,
        actions =
            ConversationsActions(
                onRefresh = viewModel::refresh,
                onOpen = { navigator.push(ConversationRoute(it)) },
                conversation =
                    ConversationActions(
                        onRename = viewModel::onRename,
                        onAddMembers = viewModel::onAddMembers,
                        onLeave = viewModel::onLeave,
                        onDelete = viewModel::onDelete,
                    ),
                new =
                    NewConversationActions(
                        onCreateRoom = viewModel::onCreateRoom,
                        onCreatePrivateRoom = viewModel::onCreatePrivateRoom,
                        onOpenDirectMessage = viewModel::onOpenDirectMessage,
                    ),
            ),
    )
}

/** What the conversations screen's controls do: [ConversationsScreen] wires them; tests pass only those they follow. */
internal class ConversationsActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (conversationId: String) -> Unit = {},
    val conversation: ConversationActions = ConversationActions(),
    val new: NewConversationActions = NewConversationActions(),
)

/**
 * The conversations as drawn from [uiState] (design 7.1): General first, then the rest by their latest
 * message, each row opening its conversation and its long-press opening its actions; and New conversation
 * for a member who may start one. Times are told against [now] in [timeZone].
 */
@Composable
internal fun ConversationsContent(
    uiState: ConversationsUiState,
    now: Instant,
    actions: ConversationsActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val newConversation = rememberNewConversationState()
    val conversationActions = rememberConversationActionsState()
    val others = remember(uiState.members, uiState.viewerId) { otherMembers(uiState.members, uiState.viewerId) }
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TabRootTopBar(title = stringResource(Res.string.chat_list_title))
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.conversations,
                    errorTitle = stringResource(Res.string.chat_list_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { ConversationsSkeleton() },
                    isEmpty = { it.isEmpty() },
                    empty = { NoConversations(mayStart = uiState.mayStart) },
                    timeZone = timeZone,
                ) { conversations ->
                    Refreshable(onRefresh = actions.onRefresh) {
                        Conversations(
                            rows = rememberRows(conversations, uiState),
                            now = now,
                            timeZone = timeZone,
                            onOpen = actions.onOpen,
                            onLongPress = conversationActions::open,
                        )
                    }
                }
                if (uiState.mayStart) {
                    ExtendedFab(
                        icon = Res.drawable.ic_plus,
                        text = stringResource(Res.string.chat_list_new_conversation),
                        onClick = newConversation::open,
                        modifier = Modifier.align(Alignment.BottomEnd).padding(NhaSpacing.space4),
                    )
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        NewConversationLayer(state = newConversation, others = others, actions = actions.new)
        ConversationActionsLayer(state = conversationActions, others = others, actions = actions.conversation)
    }
}

@Composable
private fun rememberRows(
    conversations: List<Conversation>,
    uiState: ConversationsUiState,
): List<ConversationRow> {
    val unknownName = stringResource(Res.string.chat_unknown_member)
    return remember(conversations, uiState.members, uiState.viewerId, unknownName) {
        conversationRowsOf(conversations, uiState.members, uiState.viewerId, unknownName)
    }
}

/** Pull to refresh over the rows: [onRefresh] loads them again while the handle spins. */
@Composable
private fun Refreshable(
    onRefresh: suspend () -> Unit,
    content: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    PullToRefresh(
        refreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                try {
                    onRefresh()
                } finally {
                    refreshing = false
                }
            }
        },
        modifier = Modifier.fillMaxWidth(),
        content = content,
    )
}

/** The rows on the surface, a hairline between them from the text's start (`.rows.inset`) and one under the last. */
@Composable
private fun Conversations(
    rows: List<ConversationRow>,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (String) -> Unit,
    onLongPress: (ConversationRow) -> Unit,
) {
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = FAB_ROOM)) {
        itemsIndexed(rows, key = { _, row -> row.conversation.id }) { index, row ->
            Column(modifier = Modifier.background(NhaTheme.colors.card)) {
                if (index > 0) InsetDivider()
                ConversationListRow(
                    row = row,
                    now = now,
                    timeZone = timeZone,
                    onOpen = { onOpen(row.conversation.id) },
                    onLongPress = if (hasConversationActions(row.conversation.can)) ({ onLongPress(row) }) else null,
                )
            }
        }
        item(key = "end") {
            Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.border))
        }
    }
}

/** A hairline from where the rows' text starts: the row's padding, the 40 dp icon and the gap after it. */
@Composable
private fun InsetDivider() {
    Box(
        modifier =
            Modifier
                .padding(start = NhaSpacing.space18)
                .fillMaxWidth()
                .height(NhaBorderWidth.borderWidth)
                .background(NhaTheme.colors.borderSubtle),
    )
}

@Composable
private fun NoConversations(mayStart: Boolean) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_message_circle,
            title = stringResource(Res.string.chat_list_empty),
            text = stringResource(if (mayStart) Res.string.chat_list_empty_description else Res.string.chat_list_empty_view_only),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** Rows shaped like the conversations', while they first load (design 11.1). */
@Composable
private fun ConversationsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.chat_list_loading)) {
        Column(modifier = Modifier.fillMaxWidth()) {
            repeat(SKELETON_ROWS) {
                Row(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = NhaSpacing.space18)
                            .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space10), shape = CircleShape)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth(PREVIEW_WIDTH).height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

/** Room under the last row, so New conversation covers none of it. */
private val FAB_ROOM = NhaSpacing.space24

private const val SKELETON_ROWS = 5
private const val TITLE_WIDTH = 0.45f
private const val PREVIEW_WIDTH = 0.75f
