package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.ui.components.BeingSent
import com.nothomealone.chat.ui.components.BeingSentActions
import com.nothomealone.chat.ui.components.ChatMessage
import com.nothomealone.chat.ui.components.MessageAttachments
import com.nothomealone.chat.ui.components.isShown
import com.nothomealone.chat.ui.poll.PollInMessage
import com.nothomealone.chat.ui.poll.PollInMessageActions
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_load_older
import com.nothomealone.resources.chat_messages_new_messages
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/** Who the list names and draws: the members by id, the viewer, and [nameOf] for any id. */
internal class MessagePeople(
    val byId: Map<String, Member>,
    val viewerId: String?,
    val nameOf: (memberId: String) -> String,
)

/** What the list's rows do. */
internal class MessageRowActions(
    /** A tap on a message, or holding it: its options. */
    val onOptions: (Message) -> Unit = {},
    /** A swipe right; null while the member can't write here. */
    val onReply: ((Message) -> Unit)? = null,
    val onToggleReaction: (Message, emoji: String) -> Unit = { _, _ -> },
    /** The oldest loaded message is near; `far` on the way back to one message. */
    val onLoadOlder: (far: Boolean) -> Unit = {},
    /** A tap on one of a message's images: the viewer opens at it, by its place among the message's images. */
    val onOpenImage: (Message, index: Int) -> Unit = { _, _ -> },
    /** A tap on a video or another file: its original is saved. */
    val onDownload: (MessageFile) -> Unit = {},
    /** A tap on a link the member may open, with its path. */
    val onOpenLink: (path: String) -> Unit = {},
    /**
     * A tap on another active member's avatar: the direct message with them opens. Null where none would,
     * as in a direct message, where the other member's is the one open.
     */
    val onOpenDirectMessage: ((Member) -> Unit)? = null,
    val sending: BeingSentActions = BeingSentActions(),
    /** A tap on an option of a message's poll. */
    val onVote: (Message, optionId: String) -> Unit = { _, _ -> },
    /** "4 voted" under a poll: who voted for what. */
    val onWhoVoted: (Message) -> Unit = {},
    /** The new event form offered for a closed date poll, null for none, and the tap that opens it. */
    val newEvent: NewEventSlot? = null,
    val onMakeEvent: (Message) -> Unit = {},
)

/** What the list shows: the loaded rows, whether older ones are left, and what is being loaded, saved or sent. */
internal class MessageListModel(
    val items: List<ConversationItem>,
    val hasOlder: Boolean,
    val loadingOlder: Boolean,
    /** The files whose original is being saved, whose rows show a spinner. */
    val saving: Set<String> = emptySet(),
    val beingSent: FilesBeingSent = FilesBeingSent(),
    /** The largest file the server takes, in bytes, once it said. */
    val maxFileSize: Long? = null,
    /** Without a connection nobody can vote. */
    val offline: Boolean = false,
)

/**
 * Whether the member has seen where the unread messages began: until then the screen offers to go there. It
 * lasts for the visit, however far they scroll after and whatever screen of the chat they come back from.
 */
@Stable
internal class NewMessagesSeen(
    private var seen: Boolean = false,
) {
    /** The list is drawn and "New messages" isn't in view, nor was before. */
    var waiting by mutableStateOf(false)
        private set

    fun onVisible(keys: List<Any>) {
        if (keys.isEmpty()) return
        if (ConversationItem.NewMessages.key in keys) seen = true
        waiting = !seen
    }

    companion object {
        val Saver: Saver<NewMessagesSeen, Boolean> = Saver(save = { it.seen }, restore = { NewMessagesSeen(it) })
    }
}

/**
 * The messages, the newest just above the dock: each day under its label, "New messages" where the member's
 * unread ones began, each message's row with its files, and the files being sent at the end. It opens at the
 * newest; follows new messages while at the end, and always the member's own; asks for older ones before
 * the oldest is reached; and brings the [jump]'s message into view, loading older pages until it is there.
 *
 * It is laid out from the end, so what is at the end stays there as the dock grows or the keyboard opens.
 */
@Composable
internal fun MessageList(
    model: MessageListModel,
    people: MessagePeople,
    today: LocalDate,
    timeZone: TimeZone,
    jump: MessageJumpState,
    newMessagesSeen: NewMessagesSeen,
    actions: MessageRowActions,
    padding: PaddingValues,
) {
    val listState = rememberLazyListState()
    val newestFirst = remember(model.items) { model.items.asReversed() }
    FollowTheEnd(listState, model, people.viewerId)
    LoadOlderAhead(listState, model, onLoadOlder = { actions.onLoadOlder(false) })
    JumpToMessage(listState, model, newestFirst, jump, onLoadOlder = { actions.onLoadOlder(true) })
    LaunchedEffect(listState, newMessagesSeen) {
        snapshotFlow { listState.layoutInfo.visibleItemsInfo.map { it.key } }.collect(newMessagesSeen::onVisible)
    }
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize(),
        reverseLayout = true,
        contentPadding = padding,
    ) {
        if (model.beingSent.isShown) {
            item(key = BEING_SENT_KEY) { BeingSent(model.beingSent, model.maxFileSize, actions.sending) }
        }
        items(newestFirst, key = { it.key }, contentType = { it::class }) { item ->
            when (item) {
                is ConversationItem.Day -> DayLabel(dayLabel(item.date, today))
                ConversationItem.NewMessages -> NewMessagesLine()
                is ConversationItem.Item -> MessageItem(item, model, people, today, timeZone, jump, actions)
            }
        }
        if (model.loadingOlder) item(key = "older") { LoadingOlder() }
    }
}

@Composable
private fun MessageItem(
    item: ConversationItem.Item,
    model: MessageListModel,
    people: MessagePeople,
    today: LocalDate,
    timeZone: TimeZone,
    jump: MessageJumpState,
    actions: MessageRowActions,
) {
    val message = item.message
    val author = people.byId[message.authorId]
    val onOptions = { actions.onOptions(message) }
    ChatMessage(
        message = message,
        author = author,
        viewerId = people.viewerId,
        position = item.position,
        time = clockTime(message.createdAt, timeZone),
        nameOf = people.nameOf,
        onOptions = onOptions,
        onToggleReaction = { actions.onToggleReaction(message, it) },
        onOpenQuote = jump::jumpTo,
        onOpenLink = actions.onOpenLink,
        onReply = actions.onReply?.let { reply -> { reply(message) } },
        // Never the viewer's own, nor a removed member's: the server opens no direct message with them.
        onOpenAuthor =
            author
                ?.takeIf { it.state == MemberState.Active && it.id != people.viewerId }
                ?.let { member -> actions.onOpenDirectMessage?.let { open -> { open(member) } } },
        seenBy = item.seenBy.mapNotNull(people.byId::get),
        highlighted = jump.highlighted == message.id,
        attachments =
            if (message.files.isEmpty()) {
                null
            } else {
                {
                    MessageAttachments(
                        files = message.files,
                        saving = model.saving,
                        onOpenImage = { actions.onOpenImage(message, it) },
                        onDownload = actions.onDownload,
                        onLongPress = onOptions,
                    )
                }
            },
        poll =
            message.poll?.let { poll ->
                {
                    PollInMessage(
                        question = message.text,
                        poll = poll,
                        people = people,
                        today = today,
                        offline = model.offline,
                        newEvent = actions.newEvent,
                        actions =
                            PollInMessageActions(
                                onVote = { actions.onVote(message, it) },
                                onWhoVoted = { actions.onWhoVoted(message) },
                                onMakeEvent = { actions.onMakeEvent(message) },
                                onHold = onOptions,
                            ),
                    )
                }
            },
    )
}

/** Goes to the end for a message that arrives while the end is in view, for the member's own, and for files they send. */
@Composable
private fun FollowTheEnd(
    listState: LazyListState,
    model: MessageListModel,
    viewerId: String?,
) {
    val newest = (model.items.lastOrNull() as? ConversationItem.Item)?.message
    val lastUpload =
        model.beingSent.uploads
            .lastOrNull()
            ?.id
    // Read as the rows change, before the list is laid out with them, so it says where the member was.
    val wasAtEnd =
        remember(newest?.id, lastUpload) {
            Snapshot.withoutReadObservation { listState.firstVisibleItemIndex == 0 }
        }
    var previousNewest by remember { mutableStateOf(newest?.id) }
    var previousUpload by remember { mutableStateOf(lastUpload) }
    LaunchedEffect(newest?.id, lastUpload) {
        val arrived = newest != null && previousNewest != null && newest.id != previousNewest
        val own = arrived && newest?.authorId == viewerId
        val sending = lastUpload != null && lastUpload != previousUpload
        previousNewest = newest?.id
        previousUpload = lastUpload
        if (own || sending || (arrived && wasAtEnd)) listState.animateScrollToItem(0)
    }
}

/** Asks for older messages a little before the oldest loaded one is reached, once for each page. */
@Composable
private fun LoadOlderAhead(
    listState: LazyListState,
    model: MessageListModel,
    onLoadOlder: () -> Unit,
) {
    val loadOlder by rememberUpdatedState(onLoadOlder)
    val oldest by rememberUpdatedState(if (model.hasOlder) model.items.firstOrNull { it is ConversationItem.Item }?.key else null)
    LaunchedEffect(listState) {
        snapshotFlow {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()?.index
            // The oldest message's key, so a page that failed isn't asked for over and over.
            oldest.takeIf { last != null && last >= info.totalItemsCount - LOAD_AHEAD }
        }.filterNotNull().collect { loadOlder() }
    }
}

/** Brings the [jump]'s pending message into view, asking for older pages while it isn't loaded. */
@Composable
private fun JumpToMessage(
    listState: LazyListState,
    model: MessageListModel,
    newestFirst: List<ConversationItem>,
    jump: MessageJumpState,
    onLoadOlder: () -> Unit,
) {
    val reducedMotion = NhaTheme.reducedMotion
    LaunchedEffect(jump.pending, model.items, model.loadingOlder) {
        val target = jump.pending ?: return@LaunchedEffect
        val index = newestFirst.indexOfFirst { it.key == target }
        when {
            index >= 0 -> {
                val shown = index + if (model.beingSent.isShown) 1 else 0
                val info = listState.layoutInfo
                val room = info.viewportSize.height - info.beforeContentPadding - info.afterContentPadding
                // Counted from the end: this far above it, so what followed the message shows under it.
                val above = -(room * JUMP_ABOVE_END).toInt()
                try {
                    if (reducedMotion) listState.scrollToItem(shown, above) else listState.animateScrollToItem(shown, above)
                } catch (_: CancellationException) {
                    // The member scrolls by hand, which ends the jump; when the rows changed meanwhile, it starts over instead.
                    currentCoroutineContext().ensureActive()
                }
                jump.done(target)
            }

            model.loadingOlder -> {}

            model.hasOlder -> {
                if (jump.mayAskBefore(newestFirst.lastOrNull { it is ConversationItem.Item }?.key)) onLoadOlder()
            }

            else -> {
                jump.done(null)
            }
        }
    }
}

/** How many rows before the oldest one the next page is asked for. */
private const val LOAD_AHEAD = 8

/** Where a jump puts its message, as a share of the free height above the list's end. */
private const val JUMP_ABOVE_END = 0.6f

private const val BEING_SENT_KEY = "being-sent"

@Composable
private fun LoadingOlder() {
    Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space2), contentAlignment = Alignment.Center) {
        Spinner(contentDescription = stringResource(Res.string.chat_messages_load_older))
    }
}

/** A quiet label in the middle: a day, or what the files under it are. */
@Composable
internal fun DayLabel(label: String) {
    Text(
        text = label,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        textAlign = TextAlign.Center,
        modifier =
            Modifier
                .fillMaxWidth()
                .semantics { heading() }
                .padding(horizontal = NhaSpacing.space5)
                .padding(top = NhaSpacing.space3Point5, bottom = NhaSpacing.space1),
    )
}

/** "New messages": an Ember line across the list, its label at the end. */
@Composable
private fun NewMessagesLine() {
    val colors = NhaTheme.colors
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space5)
                .padding(top = NhaSpacing.space3, bottom = NhaSpacing.space0Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f).height(NhaBorderWidth.borderWidth).background(colors.indicator))
        Text(
            text = stringResource(Res.string.chat_messages_new_messages),
            style = NhaTheme.typography.bodySm.copy(fontWeight = NhaFontWeight.weightSemibold),
            color = colors.brandSubtleForeground,
        )
    }
}
