package com.nothomealone.chat.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.links.ModuleLink
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_direct_message
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_messages_deleted
import com.nothomealone.resources.chat_messages_edited
import com.nothomealone.resources.chat_messages_menu
import com.nothomealone.resources.chat_messages_pinned
import com.nothomealone.resources.chat_messages_reply
import com.nothomealone.resources.chat_messages_seen_by
import com.nothomealone.resources.chat_reactions_chip
import com.nothomealone.resources.chat_reactions_label
import com.nothomealone.resources.chat_reactions_you
import com.nothomealone.resources.chat_reply_go_to
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_reply
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.mentions.MessageSegment
import com.nothomealone.ui.mentions.mentionedText
import com.nothomealone.ui.mentions.parseMessageText
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/**
 * One message of a conversation, in one column as the web's ChatMessage (design-system 0017, option A):
 * the author's avatar in the gutter, their name, the time and "Pinned" on the first of a group
 * ([position]), then the content as wide as the screen, with no bubble. The viewer's own looks the same,
 * their name in Ember text; the avatar carries the member's colour, the name and the text never do
 * (decision 0007). A message mentioning the viewer, not their own, takes the soft Ember tint with a bar
 * at its edge. The following messages of a group leave the gutter empty; a tap shows their time there.
 *
 * In order: the quote of the message it replies to (a tap calls [onOpenQuote] with its id, to jump to
 * it), the item it links to as a card (a tap on one the member may open calls [onOpenLink] with its path),
 * the [attachments] the files Task draws, the text with each mention by name ([nameOf]; the viewer's own
 * filled) and "edited". A deleted message shows "Message deleted" alone. Under it, its
 * reactions as chips with their counts, the viewer's own selected; a tap calls [onToggleReaction], while
 * the message may be reacted to. Then, at the end of the line, the avatars of [seenBy], the members
 * whose newest read message this is.
 *
 * A long-press calls [onLongPress]: the screen lifts the message, ticks and opens its actions. Given
 * [onReply], swiping the row right past a threshold replies, the web's Reply; with reduced motion it
 * snaps back rather than springing. Screen readers hear the message as one node, "Anna, 08:10, text",
 * with Reply and Message actions as its actions. [highlighted] rings it, as after a jump to it. Given
 * [onOpenAuthor], the avatar is a button, "Message Anna", that opens the direct message with the author.
 */
@Composable
fun ChatMessage(
    message: Message,
    author: Member?,
    viewerId: String?,
    position: GroupPosition,
    time: String,
    nameOf: (memberId: String) -> String,
    onLongPress: () -> Unit,
    onToggleReaction: (emoji: String) -> Unit,
    onOpenQuote: (messageId: String) -> Unit,
    onOpenLink: (path: String) -> Unit,
    modifier: Modifier = Modifier,
    onReply: (() -> Unit)? = null,
    onOpenAuthor: (() -> Unit)? = null,
    seenBy: List<Member> = emptyList(),
    highlighted: Boolean = false,
    attachments: (@Composable () -> Unit)? = null,
) {
    val own = viewerId != null && message.authorId == viewerId
    // From the text, as the web reads it, so a mention shows the moment the message does.
    val mentionsViewer =
        !own &&
            !message.deleted &&
            viewerId != null &&
            parseMessageText(message.text).any { it is MessageSegment.Mention && it.memberId == viewerId.lowercase() }
    val canReply = onReply != null && !message.deleted && message.can.reply
    Column(modifier = modifier.fillMaxWidth()) {
        SwipeToReply(enabled = canReply, onReply = { onReply?.invoke() }) {
            MessageRow(
                message = message,
                author = author,
                own = own,
                mentionsViewer = mentionsViewer,
                position = position,
                viewerId = viewerId,
                time = time,
                nameOf = nameOf,
                highlighted = highlighted,
                onLongPress = onLongPress,
                onReply = if (canReply) onReply else null,
                onOpenAuthor = onOpenAuthor,
                onToggleReaction = onToggleReaction,
                onOpenQuote = onOpenQuote,
                onOpenLink = onOpenLink,
                attachments = attachments,
            )
        }
        if (seenBy.isNotEmpty()) SeenBy(members = seenBy, modifier = Modifier.align(Alignment.End))
    }
}

/** The widest a message's link and files grow, as the web's 400 px cards and images. */
private val AttachmentsMaxWidth = 400.dp

/** The widest a reply's quote grows, as the web's. */
private val QuoteMaxWidth = 560.dp

/** The width of a mention's bar and a quote's bar. */
private val BarWidth = NhaSpacing.space0Point5 + NhaBorderWidth.borderWidth

/** How far a message is swiped right to reply. */
private val ReplyThreshold = 64.dp

@Composable
private fun MessageRow(
    message: Message,
    author: Member?,
    own: Boolean,
    mentionsViewer: Boolean,
    position: GroupPosition,
    viewerId: String?,
    time: String,
    nameOf: (memberId: String) -> String,
    highlighted: Boolean,
    onLongPress: () -> Unit,
    onReply: (() -> Unit)?,
    onOpenAuthor: (() -> Unit)?,
    onToggleReaction: (emoji: String) -> Unit,
    onOpenQuote: (messageId: String) -> Unit,
    onOpenLink: (path: String) -> Unit,
    attachments: (@Composable () -> Unit)?,
) {
    val colors = NhaTheme.colors
    val heads = position == GroupPosition.Single || position == GroupPosition.First
    val ends = position == GroupPosition.Single || position == GroupPosition.Last
    val name = nameOf(message.authorId)
    val replyLabel = stringResource(Res.string.chat_messages_reply)
    val menuLabel = stringResource(Res.string.chat_messages_menu)
    // A tap shows a following message's time in the gutter, as a tap focuses the web's row.
    var timeShown by remember { mutableStateOf(false) }
    val ring = colors.ring
    val bar = colors.indicator
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(top = if (heads) NhaSpacing.space1Point5 else NhaSpacing.space0)
                .then(if (mentionsViewer) Modifier.background(colors.brandSubtle) else Modifier)
                .drawBehind {
                    if (mentionsViewer) drawRect(bar, size = Size(BarWidth.toPx(), size.height))
                    if (highlighted) {
                        val width = NhaSpacing.space0Point5.toPx()
                        drawRect(
                            ring,
                            topLeft = Offset(width / 2, width / 2),
                            size = Size(size.width - width, size.height - width),
                            style = Stroke(width),
                        )
                    }
                }.then(
                    if (message.deleted) {
                        Modifier
                    } else {
                        Modifier.pointerInput(onLongPress, heads) {
                            detectTapGestures(
                                onTap = if (heads) null else ({ timeShown = !timeShown }),
                                onLongPress = { onLongPress() },
                            )
                        }
                    },
                ).semantics(mergeDescendants = true) {
                    if (!message.deleted) {
                        onLongClick(label = menuLabel) {
                            onLongPress()
                            true
                        }
                        if (onReply != null) {
                            customActions = listOf(CustomAccessibilityAction(replyLabel) { onReply().let { true } })
                        }
                    }
                }.padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = if (heads) NhaSpacing.space2 else NhaSpacing.space0Point5,
                    bottom = if (ends) NhaSpacing.space2 else NhaSpacing.space0Point5,
                ),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Gutter(
            author = author,
            name = name,
            heads = heads,
            time = time,
            timeShown = timeShown,
            onOpen = onOpenAuthor,
            onLongPress = onLongPress,
        )
        Column(modifier = Modifier.weight(1f)) {
            if (heads) {
                Header(name = name, own = own, time = time, pinned = message.pinned != null)
            } else {
                // The name isn't shown on a following message; screen readers still hear who wrote it.
                Box(modifier = Modifier.semantics { contentDescription = name })
                if (message.pinned != null) PinMark()
            }
            if (message.deleted) {
                Deleted()
            } else {
                message.replyTo?.let { quote ->
                    Quote(quote = quote, nameOf = nameOf, onOpen = { onOpenQuote(quote.messageId) }, onLongPress = onLongPress)
                }
                message.link?.let { link ->
                    ModuleLink(
                        link = link,
                        onOpen = onOpenLink,
                        onLongClick = onLongPress,
                        // Spaced as the files' column, so a link over files sits as one more of them.
                        modifier =
                            Modifier
                                .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1)
                                .widthIn(max = AttachmentsMaxWidth),
                    )
                }
                if (attachments != null) {
                    Box(modifier = Modifier.widthIn(max = AttachmentsMaxWidth)) { attachments() }
                }
                val edited = message.editedAt != null
                if (message.text.isNotEmpty() || edited) {
                    Text(
                        text = messageText(message.text, edited, viewerId, nameOf),
                        style = NhaTheme.typography.body,
                        color = colors.foreground,
                    )
                }
            }
            if (!message.deleted && message.reactions.isNotEmpty()) {
                ReactionChips(
                    reactions = message.reactions,
                    viewerId = viewerId,
                    nameOf = nameOf,
                    enabled = message.can.react,
                    onToggle = onToggleReaction,
                    modifier = Modifier.padding(top = NhaSpacing.space1Point5),
                )
            }
        }
    }
}

/**
 * The avatar on the first message of a group, a button calling [onOpen] when given; on the others, the time
 * once the message is tapped.
 */
@Composable
private fun Gutter(
    author: Member?,
    name: String,
    heads: Boolean,
    time: String,
    timeShown: Boolean,
    onOpen: (() -> Unit)?,
    onLongPress: () -> Unit,
) {
    Box(modifier = Modifier.width(AvatarSize.Sm.diameter), contentAlignment = Alignment.TopEnd) {
        if (heads) {
            Box(modifier = Modifier.padding(top = NhaSpacing.space0Point5)) {
                if (onOpen == null) {
                    // The header names the author; the avatar adds nothing for a screen reader.
                    Box(modifier = Modifier.clearAndSetSemantics {}) {
                        Avatar(name = name, color = memberColor(author?.colour), size = AvatarSize.Sm, photoUrl = author?.avatarUrl)
                    }
                } else {
                    AuthorButton(author = author, name = name, onOpen = onOpen, onLongPress = onLongPress)
                }
            }
        } else {
            // Hidden rather than left out, so screen readers hear every message's time.
            Text(
                text = time,
                style = NhaTheme.typography.mono,
                color = NhaTheme.colors.subtleForeground,
                maxLines = 1,
                modifier = Modifier.wrapContentWidth(Alignment.End, unbounded = true).alpha(if (timeShown) 1f else 0f),
            )
        }
    }
}

/**
 * The author's avatar as a button, "Message Anna", dimmed while pressed. It keeps its 32 dp so the row
 * doesn't move; Compose's touch bounds reach the 48 dp target around it where nothing nearer takes the
 * touch. It takes the row's long-press too, which its own click handling would otherwise swallow.
 */
@Composable
private fun AuthorButton(
    author: Member?,
    name: String,
    onOpen: () -> Unit,
    onLongPress: () -> Unit,
) {
    val label = stringResource(Res.string.chat_direct_message, author?.displayName ?: name)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Box(
        modifier =
            Modifier
                .nhaFocusRing(interactionSource, CircleShape)
                .alpha(if (pressed) PRESSED_ALPHA else 1f)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onLongClick = onLongPress,
                    onClick = onOpen,
                ).semantics { contentDescription = label },
    ) {
        Avatar(
            name = name,
            color = memberColor(author?.colour),
            size = AvatarSize.Sm,
            photoUrl = author?.avatarUrl,
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}

/** How far a pressed avatar dims, as the web's hover and pressed opacity. */
private const val PRESSED_ALPHA = 0.7f

/** The name, the viewer's own in Ember text, then the time and, on a pinned message, "Pinned". */
@Composable
private fun Header(
    name: String,
    own: Boolean,
    time: String,
    pinned: Boolean,
) {
    val colors = NhaTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Text(
            text = name,
            style = NhaTheme.typography.body.copy(fontWeight = NhaFontWeight.weightSemibold),
            color = if (own) colors.brandSubtleForeground else colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false).alignByBaseline(),
        )
        Text(
            text = time,
            style = NhaTheme.typography.mono,
            color = colors.subtleForeground,
            maxLines = 1,
            modifier = Modifier.alignByBaseline(),
        )
        if (pinned) PinMark(modifier = Modifier.align(Alignment.CenterVertically))
    }
}

/** A pin in the indicator colour and "Pinned". */
@Composable
private fun PinMark(modifier: Modifier = Modifier) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_pin, contentDescription = null, size = 14.dp, tint = NhaTheme.colors.indicator)
        Text(
            text = stringResource(Res.string.chat_messages_pinned),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.mutedForeground,
            maxLines = 1,
        )
    }
}

/** "Message deleted" behind a bin, in the place of a deleted message's content. */
@Composable
private fun Deleted() {
    val color = NhaTheme.colors.subtleForeground
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon = Res.drawable.ic_trash_2, contentDescription = null, size = NhaSpacing.space4, tint = color)
        Text(text = stringResource(Res.string.chat_messages_deleted), style = NhaTheme.typography.bodySm, color = color)
    }
}

/** A stored text with its mentions by name ([mentionedText]), then "edited" when [edited]. */
@Composable
private fun messageText(
    text: String,
    edited: Boolean,
    viewerId: String?,
    nameOf: (memberId: String) -> String,
): AnnotatedString {
    val editedStyle =
        NhaTheme.typography.caption
            .toSpanStyle()
            .copy(color = NhaTheme.colors.subtleForeground)
    val editedLabel = stringResource(Res.string.chat_messages_edited)
    val mentioned = mentionedText(text, viewerId, nameOf)
    return buildAnnotatedString {
        append(mentioned)
        if (edited) {
            if (text.isNotEmpty()) append("  ")
            withStyle(editedStyle) { append(editedLabel) }
        }
    }
}

/** The quote of the message replied to: its author over its start, or "Message deleted"; a tap jumps to it. */
@Composable
private fun Quote(
    quote: ReplyQuote,
    nameOf: (memberId: String) -> String,
    onOpen: () -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = NhaTheme.colors
    val name = nameOf(quote.authorId)
    val bar = colors.borderStrong
    val shape = RoundedCornerShape(NhaSpacing.space0Point5)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val gone = quote.deleted || quote.text == null
    Column(
        modifier =
            Modifier
                .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1Point5)
                .widthIn(max = QuoteMaxWidth)
                .fillMaxWidth()
                .nhaFocusRing(interactionSource, shape)
                .background(if (pressed) colors.accentPressed else Color.Transparent, shape)
                // The pressed fill is its indication, as the design system's buttons shade theirs. The quote
                // takes the row's long-press too, which its own click handling would otherwise swallow.
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    onClickLabel = stringResource(Res.string.chat_reply_go_to, name),
                    role = Role.Button,
                    onLongClick = onLongPress,
                    onClick = onOpen,
                ).drawBehind { drawRect(bar, size = Size(BarWidth.toPx(), size.height)) }
                .padding(
                    start = BarWidth + NhaSpacing.space3,
                    end = NhaSpacing.space2,
                    top = NhaSpacing.space0Point5,
                    bottom = NhaSpacing.space0Point5,
                ),
    ) {
        Text(
            text = name,
            style = NhaTheme.typography.bodySm.copy(fontWeight = NhaFontWeight.weightSemibold),
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = quotePreview(quote, nameOf),
            style = if (gone) NhaTheme.typography.bodySm.copy(fontStyle = FontStyle.Italic) else NhaTheme.typography.bodySm,
            color = if (gone) colors.subtleForeground else colors.mutedForeground,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun quotePreview(
    quote: ReplyQuote,
    nameOf: (memberId: String) -> String,
): String {
    val text = quote.text
    val link = quote.link
    return when {
        quote.deleted || text == null -> stringResource(Res.string.chat_messages_deleted)
        text.isNotEmpty() -> plainMessageText(text, nameOf)
        link != null -> moduleLinkLabel(link)
        quote.fileCount == 1 && quote.firstFileName != null -> quote.firstFileName
        else -> pluralStringResource(Res.plurals.chat_files_count, quote.fileCount, quote.fileCount)
    }
}

/** The reactions under a message, one chip per emoji with its count, the viewer's own selected. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReactionChips(
    reactions: List<Reaction>,
    viewerId: String?,
    nameOf: (memberId: String) -> String,
    enabled: Boolean,
    onToggle: (emoji: String) -> Unit,
    modifier: Modifier,
) {
    val label = stringResource(Res.string.chat_reactions_label)
    val you = stringResource(Res.string.chat_reactions_you)
    FlowRow(
        modifier = modifier.semantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        reactions.forEach { reaction ->
            val who = reaction.memberIds.joinToString(", ") { if (it == viewerId) you else nameOf(it) }
            val name = reactionOf(reaction.emoji)?.let { stringResource(it.name) } ?: reaction.emoji
            val description = stringResource(Res.string.chat_reactions_chip, name, who)
            Chip(
                text = reaction.memberIds.size.toString(),
                selected = viewerId != null && viewerId in reaction.memberIds,
                onSelectedChange = { onToggle(reaction.emoji) },
                enabled = enabled,
                leading = { Text(text = reaction.emoji, modifier = Modifier.clearAndSetSemantics {}) },
                modifier = Modifier.semantics { contentDescription = description },
            )
        }
    }
}

/** The avatars of who read up to this message, at the end of the line; one description, "Seen by Anna, Tomek". */
@Composable
private fun SeenBy(
    members: List<Member>,
    modifier: Modifier,
) {
    val description = stringResource(Res.string.chat_messages_seen_by, members.joinToString(", ") { it.displayName })
    AvatarStack(
        members = members.map { AvatarStackMember(name = it.displayName, color = memberColor(it.colour), photoUrl = it.avatarUrl) },
        modifier =
            modifier
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1)
                .clearAndSetSemantics { contentDescription = description },
    )
}

/**
 * Lets [content] be dragged right, a reply arrow fading in behind it; let go past [ReplyThreshold], it
 * calls [onReply]. It goes back with the design's easing, or at once with reduced motion.
 */
@Composable
private fun SwipeToReply(
    enabled: Boolean,
    onReply: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (!enabled) {
        content()
        return
    }
    val offset = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val threshold = with(LocalDensity.current) { ReplyThreshold.toPx() }
    val reducedMotion = NhaTheme.reducedMotion
    Box(contentAlignment = Alignment.CenterStart) {
        Icon(
            icon = Res.drawable.ic_reply,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(start = NhaSpacing.space4).alpha((offset.value / threshold).coerceIn(0f, 1f)),
        )
        Box(
            modifier =
                Modifier
                    .offset { IntOffset(offset.value.roundToInt(), 0) }
                    .draggable(
                        orientation = Orientation.Horizontal,
                        state =
                            rememberDraggableState { delta ->
                                scope.launch {
                                    offset.snapTo(
                                        (offset.value + delta).coerceIn(
                                            0f,
                                            threshold * 1.5f,
                                        ),
                                    )
                                }
                            },
                        onDragStopped = {
                            if (offset.value >= threshold) onReply()
                            if (reducedMotion) {
                                offset.snapTo(
                                    0f,
                                )
                            } else {
                                offset.animateTo(0f, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
                            }
                        },
                    ),
        ) {
            content()
        }
    }
}
