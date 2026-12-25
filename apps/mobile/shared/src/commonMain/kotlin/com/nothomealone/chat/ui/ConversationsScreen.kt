package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.MessageSearchRoute
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.ROOM_NAME_MAX_LENGTH
import com.nothomealone.chat.data.conversationRowsOf
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.data.unreadLabel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_list_empty_view_only
import com.nothomealone.resources.chat_list_title
import com.nothomealone.resources.chat_screens_empty_text
import com.nothomealone.resources.chat_screens_empty_title
import com.nothomealone.resources.chat_screens_filtered_text
import com.nothomealone.resources.chat_screens_find
import com.nothomealone.resources.chat_screens_find_or_start
import com.nothomealone.resources.chat_screens_getting_chats
import com.nothomealone.resources.chat_screens_load_failed_title
import com.nothomealone.resources.chat_screens_make_room
import com.nothomealone.resources.chat_screens_new_chat
import com.nothomealone.resources.chat_screens_no_people
import com.nothomealone.resources.chat_screens_no_rooms
import com.nothomealone.resources.chat_screens_nothing_unread
import com.nothomealone.resources.chat_screens_nothing_unread_text
import com.nothomealone.resources.chat_screens_people_only
import com.nothomealone.resources.chat_screens_rooms_only
import com.nothomealone.resources.chat_screens_unread_in_chats
import com.nothomealone.resources.chat_screens_unread_only
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_message_square_dot
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.settings.NotificationSettingsRoute
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.foldForSearch
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/**
 * The Chat tab's root: [ConversationsContent] wired to [viewModel], its failures shown as snackbars, and a
 * chat made or opened here pushed at once.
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
                onSearchMessages = { navigator.push(MessageSearchRoute(it)) },
                onOpenNotificationSettings = { navigator.push(NotificationSettingsRoute()) },
                conversation = viewModel.changes.actions(),
                links = conversationLinksTo(navigator),
                new =
                    NewConversationActions(
                        onCreateRoom = viewModel::onCreateRoom,
                        onCreatePrivateRoom = viewModel::onCreatePrivateRoom,
                        onOpenDirectMessage = viewModel::onOpenDirectMessage,
                    ),
            ),
    )
}

/** What the chats screen's controls do: [ConversationsScreen] wires them; tests pass only those they follow. */
internal class ConversationsActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (conversationId: String) -> Unit = {},
    val onSearchMessages: (query: String) -> Unit = {},
    val onOpenNotificationSettings: () -> Unit = {},
    /** What a held chat's options change. */
    val conversation: ConversationActions = ConversationActions(),
    /** The screens a held chat's options lead to. */
    val links: ConversationLinks = ConversationLinks(),
    val new: NewConversationActions = NewConversationActions(),
)

/** What is open over the chats' dock. */
private sealed interface ChatsPanel {
    data object Options : ChatsPanel

    data object NewChat : ChatsPanel

    data class NewRoom(
        val name: String = "",
    ) : ChatsPanel

    data class OfChat(
        val conversationId: String,
        val panel: ConversationPanel,
    ) : ChatsPanel
}

/** Which chats show, and which panel is open. */
@Stable
private class ChatsScreenState(
    filter: ChatsFilter,
) {
    var filter by mutableStateOf(filter)
    var panel: ChatsPanel? by mutableStateOf(null)

    fun close() {
        panel = null
    }

    fun openOptions(row: ConversationRow) {
        panel = ChatsPanel.OfChat(row.conversation.id, ConversationPanel.Options)
    }
}

/**
 * The chats as drawn from [uiState]: General first, then the rest by their latest message, or those of one filter.
 * The dock's field finds a chat, a message or a name for a room, and the plus starts a chat. Holding a row opens
 * the chat's options. Times are told against [now] in [timeZone]. Offline, finding a chat still works and the
 * changes are away.
 */
@Composable
internal fun ConversationsContent(
    uiState: ConversationsUiState,
    now: Instant,
    actions: ConversationsActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    var savedFilter by rememberSaveable { mutableStateOf(ChatsFilter.All) }
    val state = remember { ChatsScreenState(savedFilter) }
    LaunchedEffect(state.filter) { savedFilter = state.filter }
    val find = rememberFindText()
    val rows = rememberRows(uiState)
    val row: @Composable (ConversationRow, onPicked: () -> Unit) -> Unit = { shown, onPicked ->
        // Found while typing it is in a panel, which goes first; in the list it opens at once.
        val dock = LocalDockState.current
        ConversationListRow(
            row = shown,
            now = now,
            timeZone = timeZone,
            onOpen = {
                onPicked()
                dock.closeThen { actions.onOpen(shown.conversation.id) }
            },
            onOptions = {
                onPicked()
                dock.closeThen { state.openOptions(shown) }
            },
        )
    }
    ScreenLayout(
        title = stringResource(Res.string.chat_list_title),
        status = chatsStatus(uiState, timeZone),
        filters =
            filterName(state.filter)?.let { name ->
                { ChipRow { ActiveFilterChip(name, onRemove = { state.filter = ChatsFilter.All }) } }
            },
        dock = { dock -> ChatsDock(dock, state, find, uiState, rows, actions, snackbar) { row(it, find::clear) } },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            ChatsBody(uiState, state.filter, rows, padding) { row(it) {} }
        }
    }
}

@Composable
private fun rememberRows(uiState: ConversationsUiState): List<ConversationRow> {
    val unknownName = stringResource(Res.string.chat_unknown_member)
    return remember(uiState.loaded, uiState.members, uiState.viewerId, unknownName) {
        conversationRowsOf(uiState.loaded.orEmpty(), uiState.members, uiState.viewerId, unknownName)
    }
}

@Composable
private fun chatsStatus(
    uiState: ConversationsUiState,
    timeZone: TimeZone,
): ScreenStatus {
    val content = uiState.conversations as? LoadState.Content
    val loadedAt = content?.let { clockTime(it.loadedAt, timeZone) }
    return when {
        uiState.offline -> offlineStatus(asOf = loadedAt)
        uiState.conversations is LoadState.Error -> couldNotLoadStatus()
        content == null -> gettingStatus(Res.string.chat_screens_getting_chats)
        content.staleError != null -> couldNotLoadStatus(asOf = loadedAt)
        else -> ScreenStatus(unreadStatus(content.data))
    }
}

/** "5 unread in 2 chats". */
@Composable
private fun unreadStatus(conversations: List<Conversation>): String {
    val chats = conversations.count(ChatsFilter.Unread::shows)
    if (chats == 0) return stringResource(Res.string.chat_screens_nothing_unread)
    val messages = unreadLabel(conversations.sumOf { it.unreadCount })
    return pluralStringResource(Res.plurals.chat_screens_unread_in_chats, chats, messages, chats)
}

/** What the chip under the title says; null while every chat shows. */
@Composable
private fun filterName(filter: ChatsFilter): String? =
    when (filter) {
        ChatsFilter.All -> null
        ChatsFilter.Unread -> stringResource(Res.string.chat_screens_unread_only)
        ChatsFilter.Rooms -> stringResource(Res.string.chat_screens_rooms_only)
        ChatsFilter.People -> stringResource(Res.string.chat_screens_people_only)
    }

@Composable
private fun ChatsBody(
    uiState: ConversationsUiState,
    filter: ChatsFilter,
    rows: List<ConversationRow>,
    padding: PaddingValues,
    row: @Composable (ConversationRow) -> Unit,
) {
    val shown = rows.filter { filter.shows(it.conversation) }
    when {
        uiState.conversations == LoadState.Loading -> {
            ScreenLoading(padding)
        }

        uiState.conversations is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_message_circle,
                title = stringResource(Res.string.chat_screens_load_failed_title),
                text = stringResource(loadErrorReason(uiState.conversations.cause)),
                padding = padding,
            )
        }

        shown.isEmpty() -> {
            NoChats(filter, uiState.mayStart, padding)
        }

        else -> {
            LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
                items(shown, key = { it.conversation.id }) { row(it) }
            }
        }
    }
}

@Composable
private fun NoChats(
    filter: ChatsFilter,
    mayStart: Boolean,
    padding: PaddingValues,
) {
    val icon =
        when (filter) {
            ChatsFilter.All -> Res.drawable.ic_message_circle
            ChatsFilter.Unread -> Res.drawable.ic_message_square_dot
            ChatsFilter.Rooms -> Res.drawable.ic_users
            ChatsFilter.People -> Res.drawable.ic_user
        }
    val (title, text) =
        when (filter) {
            ChatsFilter.All -> {
                Res.string.chat_screens_empty_title to
                    if (mayStart) Res.string.chat_screens_empty_text else Res.string.chat_list_empty_view_only
            }

            ChatsFilter.Unread -> {
                Res.string.chat_screens_nothing_unread to Res.string.chat_screens_nothing_unread_text
            }

            ChatsFilter.Rooms -> {
                Res.string.chat_screens_no_rooms to Res.string.chat_screens_filtered_text
            }

            ChatsFilter.People -> {
                Res.string.chat_screens_no_people to Res.string.chat_screens_filtered_text
            }
        }
    ScreenMessage(icon, stringResource(title), stringResource(text), padding)
}

@Composable
private fun ChatsDock(
    dock: DockState,
    state: ChatsScreenState,
    find: FindText,
    uiState: ConversationsUiState,
    rows: List<ConversationRow>,
    actions: ConversationsActions,
    snackbar: SnackbarHostState,
    foundRow: @Composable (ConversationRow) -> Unit,
) {
    val mayStart = uiState.mayStart && !uiState.offline && uiState.loaded != null
    val placeholder = stringResource(if (mayStart) Res.string.chat_screens_find_or_start else Res.string.chat_screens_find)
    val onMakeRoom: (String) -> Unit = { name ->
        find.clear()
        dock.closeThen { state.panel = ChatsPanel.NewRoom(name) }
    }
    val found =
        if (find.open && uiState.loaded != null) {
            val typed = foldForSearch(find.text)
            chatsFoundPanel(
                title = placeholder,
                text = find.text,
                found = rows.filter { typed in foldForSearch(conversationTitle(it)) }.take(FOUND_SHOWN),
                row = foundRow,
                onSearchMessages =
                    { query: String ->
                        find.clear()
                        dock.closeThen { actions.onSearchMessages(query) }
                    }.takeUnless { uiState.offline },
                onMakeRoom = onMakeRoom.takeIf { mayStart },
                onClose = find::close,
            )
        } else {
            null
        }
    MainScreenDock(state = dock, snackbar = snackbar, panel = openPanel(dock, state, uiState, rows, actions) ?: found) {
        val onOptions = { state.panel = ChatsPanel.Options }
        if (uiState.conversations is LoadState.Error) {
            TryAgainRow(actions.onRefresh, onOptions)
        } else {
            DockFieldRow(
                state = find.input,
                onFocus = find::reopen,
                placeholder = placeholder,
                sendLabel = stringResource(Res.string.chat_screens_make_room),
                onSend = onMakeRoom.takeIf { mayStart },
                onOptions = onOptions,
                fullForm =
                    if (mayStart) {
                        DockAction(stringResource(Res.string.chat_screens_new_chat)) { state.panel = ChatsPanel.NewChat }
                    } else {
                        null
                    },
                maxLength = ROOM_NAME_MAX_LENGTH,
            )
        }
    }
}

@Composable
private fun openPanel(
    dock: DockState,
    state: ChatsScreenState,
    uiState: ConversationsUiState,
    rows: List<ConversationRow>,
    actions: ConversationsActions,
): DockPanel? {
    val others = remember(uiState.members, uiState.viewerId) { otherMembers(uiState.members, uiState.viewerId) }
    return when (val panel = state.panel) {
        null -> {
            null
        }

        ChatsPanel.Options -> {
            chatsOptionsPanel(
                filter = state.filter,
                onFilter = { state.filter = it },
                onOpenNotificationSettings = actions.onOpenNotificationSettings,
                onClose = state::close,
            )
        }

        ChatsPanel.NewChat -> {
            newChatPanel(
                others = others,
                onPick = { member -> dock.closeThen { actions.new.onOpenDirectMessage(member.id) } },
                onMakeRoom = { dock.closeThen { state.panel = ChatsPanel.NewRoom() } },
                onClose = state::close,
            )
        }

        is ChatsPanel.NewRoom -> {
            newRoomPanel(name = panel.name, others = others, actions = actions.new, onClose = state::close)
        }

        is ChatsPanel.OfChat -> {
            // As it is now: another member may have renamed or deleted it.
            rows.firstOrNull { it.conversation.id == panel.conversationId }?.let { row ->
                conversationPanel(
                    panel = panel.panel,
                    conversation = row.conversation,
                    name = conversationTitle(row),
                    others = others,
                    needsConnection = uiState.offline,
                    actions = actions.conversation,
                    links = actions.links,
                    onPanel = { next -> state.panel = next?.let { panel.copy(panel = it) } },
                )
            }
        }
    }
}
