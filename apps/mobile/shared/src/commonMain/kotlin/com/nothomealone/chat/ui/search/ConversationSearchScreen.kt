package com.nothomealone.chat.ui.search

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.ui.GoneChatScreen
import com.nothomealone.chat.ui.files.ChatFileRow
import com.nothomealone.chat.ui.listTime
import com.nothomealone.chat.ui.name
import com.nothomealone.chat.ui.rememberNameOf
import com.nothomealone.chat.ui.showChat
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_screens_files_load_failed_title
import com.nothomealone.resources.chat_screens_getting_messages
import com.nothomealone.resources.chat_screens_message_count
import com.nothomealone.resources.chat_screens_messages_section
import com.nothomealone.resources.chat_screens_nothing_found
import com.nothomealone.resources.chat_screens_option_files
import com.nothomealone.resources.chat_screens_search_field
import com.nothomealone.resources.chat_screens_search_in
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.SECTION_ROWS_SHOWN
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.sectionRows
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/** The search of one chat, pushed from its options: [ConversationSearchContent] wired to its view model. */
@Composable
internal fun ConversationSearchScreen(
    conversationId: String,
    navigator: ShellNavigator,
    viewModel: ConversationSearchViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val input = rememberTextFieldState()
    LaunchedEffect(viewModel, input) { snapshotFlow { input.text.toString() }.collect(viewModel::onQuery) }
    ConversationSearchContent(
        uiState = uiState,
        input = input,
        now = viewModel.now(),
        actions =
            ConversationSearchActions(
                onBack = navigator::back,
                onRetry = viewModel::onRetry,
                onLoadMoreMessages = viewModel::onLoadMoreMessages,
                onLoadMoreFiles = viewModel::onLoadMoreFiles,
                onOpen = { messageId ->
                    viewModel.onOpen(messageId)
                    navigator.showChat(conversationId)
                },
            ),
    )
}

/** What the search's controls do: [ConversationSearchScreen] wires them; tests pass only those they follow. */
internal class ConversationSearchActions(
    val onBack: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onLoadMoreMessages: () -> Unit = {},
    val onLoadMoreFiles: () -> Unit = {},
    val onOpen: (messageId: String) -> Unit = {},
)

/** The chat's messages and files with the text in the dock's field, which opens ready to type. */
@Composable
internal fun ConversationSearchContent(
    uiState: ConversationSearchUiState,
    input: TextFieldState,
    now: Instant,
    actions: ConversationSearchActions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val chat = uiState.chat
    val title = stringResource(Res.string.chat_screens_search_in, chat.name()).trim()
    if (chat.gone) return GoneChatScreen(title, actions.onBack)
    val found = uiState.found
    val failure = uiState.failure
    ScreenLayout(
        title = title,
        status = searchStatus(uiState),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock) {
                if (failure != null) {
                    DockTryAgainRow(onClick = actions.onRetry)
                } else {
                    DockFieldRow(
                        state = input,
                        placeholder = stringResource(Res.string.chat_screens_search_field),
                        maxLength = SEARCH_QUERY_MAX_LENGTH,
                        focusOnOpen = true,
                    )
                }
            }
        },
    ) { padding ->
        when {
            uiState.nothingTyped -> SearchStart(padding)
            failure != null -> SearchFailed(failure, padding)
            found == null -> ScreenLoading(padding)
            found.nothing -> NothingFound(found.query, padding)
            else -> ResultList(found, chat.members, now, timeZone, actions, padding)
        }
    }
}

@Composable
private fun searchStatus(uiState: ConversationSearchUiState): ScreenStatus? {
    val found = uiState.found
    return when {
        uiState.chat.offline -> offlineStatus()
        uiState.failure != null -> couldNotLoadStatus()
        uiState.nothingTyped -> null
        found == null -> gettingStatus(Res.string.chat_screens_getting_messages)
        found.nothing -> ScreenStatus(stringResource(Res.string.chat_screens_nothing_found))
        else -> ScreenStatus(foundCounts(found))
    }
}

/** "3 messages, 1 file", or the one of them there is. */
@Composable
private fun foundCounts(found: FoundInChat): String {
    val messages = found.messages.total
    val files = found.files.total
    return listOfNotNull(
        if (messages > 0) pluralStringResource(Res.plurals.chat_screens_message_count, messages, messages) else null,
        if (files > 0) pluralStringResource(Res.plurals.chat_files_count, files, files) else null,
    ).joinToString()
}

/** The messages under their title, then the files; many messages fold, so the files stay in reach. */
@Composable
private fun ResultList(
    found: FoundInChat,
    members: List<Member>,
    now: Instant,
    timeZone: TimeZone,
    actions: ConversationSearchActions,
    padding: PaddingValues,
) {
    val nameOf = rememberNameOf(members)
    val messages = found.messages
    val files = found.files
    // Another text's results start at their top, folded again.
    key(found.query) {
        var unfolded by rememberSaveable { mutableStateOf(false) }
        val folded = !unfolded && files.total > 0 && messages.total > SECTION_ROWS_SHOWN
        LazyColumn(state = rememberLazyListState(), modifier = Modifier.fillMaxSize(), contentPadding = padding) {
            if (messages.items.isNotEmpty()) {
                item(key = "messages") { SectionTitle(stringResource(Res.string.chat_screens_messages_section), count = messages.total) }
                foundMessages(if (folded) messages.firstRows() else messages, onLoadMore = actions.onLoadMoreMessages) { message ->
                    FoundMessageRow(
                        message = message,
                        query = found.query,
                        author = members.firstOrNull { it.id == message.authorId },
                        nameOf = nameOf,
                        time = listTime(message.createdAt, now, timeZone),
                        onOpen = { actions.onOpen(message.id) },
                    )
                }
                if (folded) {
                    item(key = "messages-folded") {
                        SectionMoreRow(
                            hidden = messages.total - SECTION_ROWS_SHOWN,
                            section = stringResource(Res.string.chat_screens_messages_section),
                            onClick = { unfolded = true },
                        )
                    }
                }
            }
            if (files.items.isNotEmpty()) {
                item(key = "files") { SectionTitle(stringResource(Res.string.chat_screens_option_files), count = files.total) }
                items(files.items, key = { "file-${it.file.id}" }) { sent ->
                    ChatFileRow(
                        sent = sent,
                        query = found.query,
                        nameOf = nameOf,
                        time = listTime(sent.sentAt, now, timeZone),
                        onClick = { actions.onOpen(sent.messageId) },
                    )
                }
                nextPage("files", files.nextPage, Res.string.chat_screens_files_load_failed_title, actions.onLoadMoreFiles)
            }
        }
    }
}

private fun PagedSearchState.Found<Message>.firstRows() = copy(items = items.sectionRows(expanded = false), nextPage = NextPage.None)
