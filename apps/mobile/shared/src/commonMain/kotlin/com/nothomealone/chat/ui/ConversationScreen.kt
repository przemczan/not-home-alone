package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.data.ChatMemberState
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.MentionValue
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.plainMessageText
import com.nothomealone.chat.data.seenByOf
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_conversation_load_failed
import com.nothomealone.resources.chat_messages_copied
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/**
 * Design 7.2: one conversation, [ConversationContent] wired to its [ConversationViewModel], which marks
 * it read while the screen is resumed; failures and copies show as snackbars.
 */
@Composable
fun ConversationScreen(
    conversationId: String,
    navigator: ShellNavigator,
) {
    val viewModel: ConversationViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val draft by viewModel.draft.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LifecycleResumeEffect(viewModel) {
        viewModel.onResumed()
        onPauseOrDispose { viewModel.onPaused() }
    }
    ConversationContent(
        uiState = uiState,
        draft = draft,
        now = viewModel.now(),
        snackbar = snackbar,
        actions =
            conversationActionsOf(viewModel, onBack = navigator::back) { text ->
                scope.launch {
                    clipboard.setClipEntry(plainTextClipEntry(text))
                    // Android 13 and later confirm a copy themselves.
                    if (!systemConfirmsCopy) snackbar.show(getString(Res.string.chat_messages_copied))
                }
            },
    )
}

/** The screen's actions on [viewModel]; [onCopy] puts a message's text on the clipboard. */
internal fun conversationActionsOf(
    viewModel: ConversationViewModel,
    onBack: () -> Unit,
    onCopy: (String) -> Unit,
) = ConversationScreenActions(
    onBack = onBack,
    onRefresh = viewModel::refresh,
    onLoadOlder = viewModel::loadOlder,
    onValueChange = viewModel::onValueChange,
    onSend = viewModel::onSend,
    onCancelReply = viewModel::onCancelReply,
    onCancelEdit = viewModel::onCancelEdit,
    onReply = viewModel::onReply,
    onEdit = viewModel::onEdit,
    onCopy = onCopy,
    onTogglePin = viewModel::onTogglePin,
    onDelete = viewModel::onDelete,
    onToggleReaction = viewModel::onToggleReaction,
)

/** What the conversation screen's controls do: [ConversationScreen] wires them; tests pass only those they follow. */
internal class ConversationScreenActions(
    val onBack: () -> Unit = {},
    /** "Try again" on the conversation or its messages. */
    val onRefresh: suspend () -> Unit = {},
    val onLoadOlder: () -> Unit = {},
    val onValueChange: (MentionValue) -> Unit = {},
    val onSend: () -> Unit = {},
    val onCancelReply: () -> Unit = {},
    val onCancelEdit: () -> Unit = {},
    val onReply: (Message) -> Unit = {},
    /** Edit, with what names the message's mentions. */
    val onEdit: (Message, nameOf: (String) -> String) -> Unit = { _, _ -> },
    /** Copy, with the message's text as it reads, each mention as `@Name`. */
    val onCopy: (String) -> Unit = {},
    val onTogglePin: (Message) -> Unit = {},
    val onDelete: (Message) -> Unit = {},
    val onToggleReaction: (Message, String) -> Unit = { _, _ -> },
)

/**
 * The conversation as drawn from [uiState] and [draft] (design 7.2, 7.3, 7.9): the top bar, the pinned
 * strip, the messages, who is typing and the composer, or why there is none; one that is gone says so.
 * Day labels are told against [now] in [timeZone].
 */
@Composable
internal fun ConversationContent(
    uiState: ConversationUiState,
    draft: ComposerDraft,
    now: Instant,
    actions: ConversationScreenActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val conversation = (uiState.conversation as? LoadState.Content)?.data
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        Column(modifier = Modifier.fillMaxSize()) {
            TopBar(
                title = conversation?.let { conversationName(it, uiState.members, uiState.viewerId) }.orEmpty(),
                subtitle = conversation?.let { conversationSubtitle(it) },
                navigation = { TopBarBackButton(onClick = actions.onBack) },
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (isGone(uiState.conversation)) {
                    ConversationGone(onBack = actions.onBack)
                } else {
                    ScreenState(
                        state = uiState.conversation,
                        errorTitle = stringResource(Res.string.chat_conversation_load_failed),
                        onRetry = actions.onRefresh,
                        skeleton = { ConversationLoading() },
                        timeZone = timeZone,
                    ) { loaded ->
                        ConversationBody(loaded, uiState, draft, now, actions, snackbar, timeZone)
                    }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
    }
}

/** The loaded conversation: its pins, messages, typing line and composer, and the layers over them. */
@Composable
private fun ConversationBody(
    conversation: Conversation,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    now: Instant,
    actions: ConversationScreenActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone,
) {
    val nameOf = rememberNameOf(uiState.members)
    val people =
        remember(
            uiState.members,
            uiState.viewerId,
            nameOf,
        ) { MessagePeople(uiState.members.associateBy { it.id }, uiState.viewerId, nameOf) }
    val mayWrite = conversation.can.post && !conversation.closed
    val jump = rememberMessageJumpState()
    val messageActions = rememberMessageActionsState()
    val pinsSheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    Column(modifier = Modifier.fillMaxSize()) {
        PinnedStrip(pins = uiState.pins, nameOf = nameOf, onOpen = { scope.launch { pinsSheet.show() } })
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Messages(
                conversation = conversation,
                uiState = uiState,
                people = people,
                now = now,
                timeZone = timeZone,
                jump = jump,
                liftedId = messageActions.lifted?.message?.id,
                actions =
                    MessageRowActions(
                        onLongPress = { message, top ->
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            messageActions.lift(message, top)
                        },
                        onReply = if (mayWrite) actions.onReply else null,
                        onToggleReaction = actions.onToggleReaction,
                        onLoadOlder = actions.onLoadOlder,
                    ),
                onRetry = actions.onRefresh,
            )
        }
        TypingLine(names = uiState.typing.map(nameOf))
        ComposerArea(conversation, uiState, draft, people, actions)
    }
    PinnedMessagesSheet(state = pinsSheet, pins = uiState.pins, nameOf = nameOf, onShow = jump::jumpTo, onUnpin = actions.onTogglePin)
    MessageActionsLayer(
        state = messageActions,
        people = people,
        timeZone = timeZone,
        mayWrite = mayWrite,
        actions =
            MessageActions(
                onReply = actions.onReply,
                onCopy = { actions.onCopy(plainMessageText(it.text, nameOf)) },
                onTogglePin = actions.onTogglePin,
                onEdit = { actions.onEdit(it, nameOf) },
                onDelete = actions.onDelete,
                onToggleReaction = actions.onToggleReaction,
            ),
    )
}

/** The messages in their states: loading, failed, none yet, or the list. */
@Composable
private fun Messages(
    conversation: Conversation,
    uiState: ConversationUiState,
    people: MessagePeople,
    now: Instant,
    timeZone: TimeZone,
    jump: MessageJumpState,
    liftedId: String?,
    actions: MessageRowActions,
    onRetry: suspend () -> Unit,
) {
    ScreenState(
        state = uiState.messages,
        errorTitle = stringResource(Res.string.chat_conversation_load_failed),
        onRetry = onRetry,
        skeleton = { ConversationLoading() },
        isEmpty = { it.messages.isEmpty() },
        empty = { NoMessagesYet(conversation, people) },
        timeZone = timeZone,
    ) { loaded: ConversationMessages ->
        val items = rememberItems(loaded, uiState, timeZone)
        MessageList(
            model = MessageListModel(items, loaded.hasOlder, uiState.loadingOlder, uiState.anchorFixed, liftedId),
            people = people,
            today = remember(now, timeZone) { now.toLocalDateTime(timeZone).date },
            timeZone = timeZone,
            jump = jump,
            actions = actions,
        )
    }
}

@Composable
private fun rememberItems(
    loaded: ConversationMessages,
    uiState: ConversationUiState,
    timeZone: TimeZone,
): List<ConversationItem> =
    remember(loaded.messages, uiState.newMessagesFrom, uiState.readPositions, uiState.members, uiState.viewerId, timeZone) {
        val active =
            uiState.members
                .filter { it.state == ChatMemberState.Active }
                .map { it.id }
                .toSet()
        val seenBy = seenByOf(loaded.messages, uiState.readPositions, uiState.viewerId, active)
        conversationItems(loaded.messages, uiState.newMessagesFrom, seenBy, timeZone)
    }

/** Whether the conversation is no longer the member's to see: deleted, or they left it. */
private fun isGone(state: LoadState<Conversation>): Boolean {
    val cause = (state as? LoadState.Error)?.cause
    return cause is ApiProblemException && cause.problem.type == NOT_FOUND
}

private const val NOT_FOUND = "/problems/not-found"
