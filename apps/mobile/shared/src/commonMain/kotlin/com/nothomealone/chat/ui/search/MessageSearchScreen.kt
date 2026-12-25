package com.nothomealone.chat.ui.search

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.chat.ui.conversationName
import com.nothomealone.chat.ui.listTime
import com.nothomealone.chat.ui.rememberNameOf
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_getting_messages
import com.nothomealone.resources.chat_screens_message_count
import com.nothomealone.resources.chat_screens_nothing_found
import com.nothomealone.resources.chat_screens_search_messages
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/** Search messages, pushed from the chats with what was typed there: [MessageSearchContent] wired to [viewModel]. */
@Composable
internal fun MessageSearchScreen(
    query: String,
    navigator: ShellNavigator,
    viewModel: MessageSearchViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val input = rememberTextFieldState(query)
    LaunchedEffect(viewModel, input) { snapshotFlow { input.text.toString() }.collect(viewModel.search::onQuery) }
    MessageSearchContent(
        uiState = uiState,
        input = input,
        now = viewModel.now(),
        actions =
            MessageSearchActions(
                onBack = navigator::back,
                onRetry = viewModel.search::retry,
                onLoadMore = viewModel.search::loadMore,
                onOpen = { message ->
                    viewModel.onOpen(message)
                    navigator.push(ConversationRoute(message.conversationId))
                },
            ),
    )
}

/** What the search's controls do: [MessageSearchScreen] wires them; tests pass only those they follow. */
internal class MessageSearchActions(
    val onBack: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onLoadMore: () -> Unit = {},
    val onOpen: (Message) -> Unit = {},
)

/** The messages found for the text in the dock's field, newest first, each saying which chat it is in. */
@Composable
internal fun MessageSearchContent(
    uiState: MessageSearchUiState,
    input: TextFieldState,
    now: Instant,
    actions: MessageSearchActions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val title = stringResource(Res.string.chat_screens_search_messages)
    ScreenLayout(
        title = title,
        status = searchStatus(uiState),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock) {
                if (uiState.search is PagedSearchState.Failed) {
                    DockTryAgainRow(onClick = actions.onRetry)
                } else {
                    DockFieldRow(state = input, placeholder = title, maxLength = SEARCH_QUERY_MAX_LENGTH)
                }
            }
        },
    ) { padding ->
        when (val search = uiState.search) {
            PagedSearchState.NothingTyped -> {
                SearchStart(padding)
            }

            is PagedSearchState.Searching -> {
                ScreenLoading(padding)
            }

            is PagedSearchState.Failed -> {
                SearchFailed(search.cause, padding)
            }

            is PagedSearchState.Found -> {
                FoundInChats(search, uiState, now, timeZone, actions, padding)
            }
        }
    }
}

@Composable
private fun searchStatus(uiState: MessageSearchUiState): ScreenStatus? {
    val search = uiState.search
    return when {
        uiState.offline -> offlineStatus()
        search is PagedSearchState.Failed -> couldNotLoadStatus()
        search is PagedSearchState.Searching -> gettingStatus(Res.string.chat_screens_getting_messages)
        search !is PagedSearchState.Found -> null
        search.total == 0 -> ScreenStatus(stringResource(Res.string.chat_screens_nothing_found))
        else -> ScreenStatus(pluralStringResource(Res.plurals.chat_screens_message_count, search.total, search.total))
    }
}

@Composable
private fun FoundInChats(
    found: PagedSearchState.Found<Message>,
    uiState: MessageSearchUiState,
    now: Instant,
    timeZone: TimeZone,
    actions: MessageSearchActions,
    padding: PaddingValues,
) {
    if (found.items.isEmpty()) {
        NothingFound(found.query, padding)
        return
    }
    val nameOf = rememberNameOf(uiState.members)
    // Another text's messages start at their top.
    key(found.query) {
        LazyColumn(state = rememberLazyListState(), modifier = Modifier.fillMaxSize(), contentPadding = padding) {
            foundMessages(found, onLoadMore = actions.onLoadMore) { message ->
                FoundMessageRow(
                    message = message,
                    query = found.query,
                    author = uiState.members.firstOrNull { it.id == message.authorId },
                    nameOf = nameOf,
                    time = listTime(message.createdAt, now, timeZone),
                    onOpen = { actions.onOpen(message) },
                    chatName = chatNameOf(message, uiState),
                )
            }
        }
    }
}

/** The chat the message is in; null when its author's name says it already, as in a direct message from them. */
@Composable
private fun chatNameOf(
    message: Message,
    uiState: MessageSearchUiState,
): String? {
    val conversation = uiState.conversations.firstOrNull { it.id == message.conversationId } ?: return null
    if (directMessagePartner(conversation, uiState.viewerId) == message.authorId) return null
    return conversationName(conversation, uiState.members, uiState.viewerId)
}

/** The contracts' `SEARCH_QUERY_MAX_LENGTH`. */
internal const val SEARCH_QUERY_MAX_LENGTH = 100
