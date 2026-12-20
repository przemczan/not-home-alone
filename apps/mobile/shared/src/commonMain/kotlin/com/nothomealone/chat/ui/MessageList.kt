package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.ui.components.ChatMessage
import com.nothomealone.chat.ui.components.MessageAttachments
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_load_older
import com.nothomealone.resources.chat_messages_new_messages
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.filter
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
    /** A long-press on a message; [top] is where its row starts, in the root's pixels, for the lifted copy. */
    val onLongPress: (message: Message, top: Float) -> Unit = { _, _ -> },
    /** A swipe right; null while the member can't write here. */
    val onReply: ((Message) -> Unit)? = null,
    val onToggleReaction: (Message, emoji: String) -> Unit = { _, _ -> },
    val onLoadOlder: () -> Unit = {},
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
)

/** Where the list is: the loaded rows, whether older ones are left, and what is being loaded or lifted. */
internal class MessageListModel(
    val items: List<ConversationItem>,
    val hasOlder: Boolean,
    val loadingOlder: Boolean,
    /** Whether "New messages" is placed yet, so the list opens at it; it opens once. */
    val anchorFixed: Boolean,
    /** The message lifted over the dim, whose row stays empty meanwhile. */
    val liftedId: String?,
    /** The files whose original is being saved, whose rows show a spinner. */
    val saving: Set<String> = emptySet(),
)

/**
 * The messages, oldest first, sitting at the bottom while they don't fill the screen: each day under its
 * label, "New messages" where the member's unread ones began, and each message's row with its files. It opens at
 * "New messages", else at the newest; follows new messages while at the bottom, and always the member's
 * own; asks for older ones at the top; and brings the [jump]'s message into view, loading older pages
 * until it is there.
 */
@Composable
internal fun MessageList(
    model: MessageListModel,
    people: MessagePeople,
    today: LocalDate,
    timeZone: TimeZone,
    jump: MessageJumpState,
    actions: MessageRowActions,
) {
    // At the newest from the first frame, so a cached copy shown before "New messages" is placed never
    // draws from the top and then jumps down.
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = lastIndex(model))
    val tops = remember { mutableMapOf<String, Float>() }
    ListPositioning(listState, model, people.viewerId, actions.onLoadOlder)
    JumpToMessage(listState, model, jump, actions.onLoadOlder)
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize(),
        // Rows run edge to edge, so a mention's tint spans the screen; each pads its own content.
        verticalArrangement = Arrangement.Bottom,
        contentPadding = PaddingValues(top = NhaSpacing.space2, bottom = NhaSpacing.space1),
    ) {
        if (model.loadingOlder) item(key = "older") { LoadingOlder() }
        items(model.items, key = { it.key }, contentType = { it::class }) { item ->
            when (item) {
                is ConversationItem.Day -> {
                    DaySeparator(dayLabel(item.date, today))
                }

                ConversationItem.NewMessages -> {
                    NewMessagesLine()
                }

                is ConversationItem.Item -> {
                    val message = item.message
                    val onLongPress = { actions.onLongPress(message, tops[message.id] ?: 0f) }
                    val author = people.byId[message.authorId]
                    ChatMessage(
                        message = message,
                        author = author,
                        viewerId = people.viewerId,
                        position = item.position,
                        time = clockTime(message.createdAt, timeZone),
                        nameOf = people.nameOf,
                        onLongPress = onLongPress,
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
                                        onLongPress = onLongPress,
                                    )
                                }
                            },
                        modifier =
                            Modifier
                                .onGloballyPositioned { tops[message.id] = it.positionInRoot().y }
                                .alpha(if (model.liftedId == message.id) 0f else 1f),
                    )
                }
            }
        }
    }
}

/**
 * Opens the list at "New messages" or the newest message, once; follows a new message at the bottom
 * while the newest was in view, or the member's own; and asks for older messages at the top.
 */
@Composable
private fun ListPositioning(
    listState: LazyListState,
    model: MessageListModel,
    viewerId: String?,
    onLoadOlder: () -> Unit,
) {
    var opened by remember { mutableStateOf(false) }
    val items = model.items
    LaunchedEffect(items.isNotEmpty(), model.anchorFixed) {
        if (opened || items.isEmpty() || !model.anchorFixed) return@LaunchedEffect
        val anchor = items.indexOf(ConversationItem.NewMessages)
        listState.scrollToItem(if (anchor >= 0) anchor + olderRows(model) else lastIndex(model))
        opened = true
    }
    // The newest row seen at the list's end: a message arriving after it is followed.
    var shownNewest by remember { mutableStateOf<Any?>(null) }
    LaunchedEffect(listState) {
        snapshotFlow {
            val info = listState.layoutInfo
            info.visibleItemsInfo
                .lastOrNull()
                ?.takeIf { it.index == info.totalItemsCount - 1 }
                ?.key
        }.collect { key -> if (key != null) shownNewest = key }
    }
    val newest = items.lastOrNull() as? ConversationItem.Item
    var previousNewest by remember { mutableStateOf(newest?.key) }
    LaunchedEffect(newest?.key) {
        val arrived = newest != null && previousNewest != null && newest.key != previousNewest
        if (opened && arrived && (previousNewest == shownNewest || newest.message.authorId == viewerId)) {
            listState.animateScrollToItem(lastIndex(model))
        }
        previousNewest = newest?.key
    }
    val loadOlder by rememberUpdatedState(onLoadOlder)
    val canLoad by rememberUpdatedState(opened && model.hasOlder)
    LaunchedEffect(listState) {
        snapshotFlow { listState.firstVisibleItemIndex == 0 && listState.layoutInfo.totalItemsCount > 0 }
            .filter { it }
            .collect { if (canLoad) loadOlder() }
    }
}

/** Brings the [jump]'s pending message into view, asking for older pages while it isn't loaded. */
@Composable
private fun JumpToMessage(
    listState: LazyListState,
    model: MessageListModel,
    jump: MessageJumpState,
    onLoadOlder: () -> Unit,
) {
    val reducedMotion = NhaTheme.reducedMotion
    LaunchedEffect(jump.pending, model.items, model.loadingOlder) {
        val target = jump.pending ?: return@LaunchedEffect
        val index = model.items.indexOfFirst { it.key == target }
        when {
            index >= 0 -> {
                // The row above it too, so it doesn't sit against the top edge.
                val shown = (index + olderRows(model) - 1).coerceAtLeast(0)
                if (reducedMotion) listState.scrollToItem(shown) else listState.animateScrollToItem(shown)
                jump.done(target)
            }

            model.loadingOlder -> {}

            model.hasOlder -> {
                onLoadOlder()
            }

            else -> {
                jump.done(null)
            }
        }
    }
}

/** The rows above the items: the spinner while older messages load. */
private fun olderRows(model: MessageListModel): Int = if (model.loadingOlder) 1 else 0

private fun lastIndex(model: MessageListModel): Int = model.items.lastIndex + olderRows(model)

@Composable
private fun LoadingOlder() {
    Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space2), contentAlignment = Alignment.Center) {
        Spinner(contentDescription = stringResource(Res.string.chat_messages_load_older))
    }
}

/** A day's label in a pill on a rule across the list (`.day`). */
@Composable
private fun DaySeparator(label: String) {
    val colors = NhaTheme.colors
    val shape = CircleShape
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(top = NhaSpacing.space3, bottom = NhaSpacing.space1Point5)
                .padding(horizontal = NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f).height(NhaBorderWidth.borderWidth).background(colors.border))
        Text(
            text = label,
            style = NhaTheme.typography.label,
            color = colors.mutedForeground,
            modifier =
                Modifier
                    .semantics { heading() }
                    .then(NhaTheme.shadows.xs.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                    .background(colors.card, shape)
                    .border(NhaBorderWidth.borderWidth, colors.border, shape)
                    .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space1),
        )
        Box(modifier = Modifier.weight(1f).height(NhaBorderWidth.borderWidth).background(colors.border))
    }
}

/** "New messages": an Ember line across the list, its label at the end (`.newline`). */
@Composable
private fun NewMessagesLine() {
    val colors = NhaTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = NhaSpacing.space1Point5).padding(horizontal = NhaSpacing.space4),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f).height(NhaBorderWidth.borderWidth).background(colors.indicator))
        Text(
            text = stringResource(Res.string.chat_messages_new_messages),
            style = NhaTheme.typography.label.copy(fontWeight = NhaFontWeight.weightSemibold),
            color = colors.brandSubtleForeground,
        )
    }
}
