package com.nothomealone.chat.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageSegment
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.chat.data.parseMessageText
import com.nothomealone.chat.data.plainMessageText
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_messages_deleted
import com.nothomealone.resources.chat_messages_edited
import com.nothomealone.resources.chat_messages_menu
import com.nothomealone.resources.chat_messages_reply
import com.nothomealone.resources.chat_messages_seen
import com.nothomealone.resources.chat_messages_seen_by
import com.nothomealone.resources.chat_messages_you
import com.nothomealone.resources.chat_reactions_chip
import com.nothomealone.resources.chat_reactions_label
import com.nothomealone.resources.chat_reactions_you
import com.nothomealone.resources.chat_reply_go_to
import com.nothomealone.resources.ic_reply
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/**
 * One message of a conversation (design 7.2). Another member's message sits on the left, their avatar and
 * name on the first of a run ([position]); the viewer's own sits on the right on the accent fill, unnamed.
 * In the bubble, in order: the quote of the message it replies to (a tap calls [onOpenQuote] with its id,
 * to jump to it), the [attachments] the files Task draws, the text with each mention by name ([nameOf];
 * the viewer's own bold), then "edited" and the [time]. A deleted message shows "Message deleted" alone.
 *
 * Under it, its reactions as chips with their counts, the viewer's own selected; a tap calls
 * [onToggleReaction], while the message may be reacted to. Then "Seen by" with the avatars of [seenBy],
 * the members whose newest read message this is.
 *
 * A long-press calls [onLongPress]: the screen lifts the message, ticks and opens its actions. Given
 * [onReply], swiping the bubble right past a threshold replies, the web's Reply; with reduced motion it
 * snaps back rather than springing. Screen readers hear the message as one node, "Anna, text, 08:10",
 * with Reply and Message actions as its actions. [highlighted] rings it, as after a jump to it.
 */
@Composable
fun MessageBubble(
    message: Message,
    author: ChatMember?,
    viewerId: String?,
    position: GroupPosition,
    time: String,
    nameOf: (memberId: String) -> String,
    onLongPress: () -> Unit,
    onToggleReaction: (emoji: String) -> Unit,
    onOpenQuote: (messageId: String) -> Unit,
    modifier: Modifier = Modifier,
    onReply: (() -> Unit)? = null,
    seenBy: List<ChatMember> = emptyList(),
    highlighted: Boolean = false,
    attachments: (@Composable () -> Unit)? = null,
) {
    val own = viewerId != null && message.authorId == viewerId
    val startsRun = position == GroupPosition.Single || position == GroupPosition.First
    val canReply = onReply != null && !message.deleted && message.can.reply
    Column(
        modifier = modifier.fillMaxWidth().padding(top = if (startsRun) NhaSpacing.space1Point5 else NhaSpacing.space0),
        horizontalAlignment = if (own) Alignment.End else Alignment.Start,
    ) {
        SwipeToReply(enabled = canReply, onReply = { onReply?.invoke() }) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                if (!own) AuthorAvatar(author = author, name = nameOf(message.authorId), shown = startsRun)
                Bubble(
                    message = message,
                    own = own,
                    authorName = if (!own && startsRun) nameOf(message.authorId) else null,
                    viewerId = viewerId,
                    time = time,
                    nameOf = nameOf,
                    highlighted = highlighted,
                    onLongPress = onLongPress,
                    onReply = if (canReply) onReply else null,
                    onOpenQuote = onOpenQuote,
                    attachments = attachments,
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
                modifier = if (own) Modifier else Modifier.padding(start = AvatarSize.Sm.diameter + NhaSpacing.space2),
            )
        }
        if (seenBy.isNotEmpty()) SeenBy(members = seenBy, modifier = Modifier.align(Alignment.End))
    }
}

/** The widest a bubble grows, as the design's 252 px of a 360 px screen leave room for the other side. */
private val BubbleMaxWidth = 280.dp

/** How far a bubble is swiped right to reply. */
private val ReplyThreshold = 64.dp

@Composable
private fun AuthorAvatar(
    author: ChatMember?,
    name: String,
    shown: Boolean,
) {
    if (shown) {
        // The bubble names the author; the avatar adds nothing for a screen reader.
        Box(modifier = Modifier.clearAndSetSemantics {}) {
            Avatar(name = name, color = memberColor(author?.colour), size = AvatarSize.Sm, photoUrl = author?.avatarUrl)
        }
    } else {
        Spacer(modifier = Modifier.width(AvatarSize.Sm.diameter))
    }
}

@Composable
private fun Bubble(
    message: Message,
    own: Boolean,
    authorName: String?,
    viewerId: String?,
    time: String,
    nameOf: (memberId: String) -> String,
    highlighted: Boolean,
    onLongPress: () -> Unit,
    onReply: (() -> Unit)?,
    onOpenQuote: (messageId: String) -> Unit,
    attachments: (@Composable () -> Unit)?,
) {
    val look = bubbleLook(own = own, deleted = message.deleted)
    val shape =
        if (own) {
            RoundedCornerShape(NhaRadius.lg, NhaRadius.lg, NhaRadius.sm, NhaRadius.lg)
        } else {
            RoundedCornerShape(NhaRadius.lg, NhaRadius.lg, NhaRadius.lg, NhaRadius.sm)
        }
    val speaker = if (own) stringResource(Res.string.chat_messages_you) else nameOf(message.authorId)
    val replyLabel = stringResource(Res.string.chat_messages_reply)
    val menuLabel = stringResource(Res.string.chat_messages_menu)
    val ring = NhaTheme.colors.brand
    Column(
        modifier =
            Modifier
                .widthIn(max = BubbleMaxWidth)
                .drawBehind {
                    if (highlighted) {
                        val width = (NhaSpacing.space0Point5 + NhaBorderWidth.borderWidth).toPx()
                        val radius = NhaRadius.lg.toPx()
                        drawRoundRect(ring, cornerRadius = CornerRadius(radius), style = Stroke(width * 2))
                    }
                }.bubbleSurface(look, shape)
                .then(
                    if (message.deleted) {
                        Modifier
                    } else {
                        Modifier.pointerInput(
                            onLongPress,
                        ) { detectTapGestures(onLongPress = { onLongPress() }) }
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
                }.padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space2, bottom = NhaSpacing.space1Point5),
    ) {
        // Own messages carry no visible name; screen readers still hear who wrote each one.
        if (authorName != null) {
            Text(text = authorName, style = NhaTheme.typography.label.copy(fontWeight = NhaFontWeight.weightSemibold), color = look.content)
        } else {
            Box(modifier = Modifier.semantics { contentDescription = speaker })
        }
        if (message.deleted) {
            Text(
                text = stringResource(Res.string.chat_messages_deleted),
                style = NhaTheme.typography.body.copy(fontStyle = FontStyle.Italic),
                color = look.content,
            )
        } else {
            message.replyTo?.let { quote ->
                Quote(quote = quote, own = own, nameOf = nameOf, onOpen = { onOpenQuote(quote.messageId) }, onLongPress = onLongPress)
            }
            attachments?.invoke()
            if (message.text.isNotEmpty()) {
                Text(text = messageText(message.text, own, viewerId, nameOf), style = NhaTheme.typography.body, color = look.content)
            }
        }
        TimeLine(
            time = time,
            edited = message.editedAt != null && !message.deleted,
            color = look.meta,
            modifier = Modifier.align(Alignment.End),
        )
    }
}

/** A bubble's colours: the fill, its text, the time's and the border, by whose it is. */
private data class BubbleLook(
    val fill: Color,
    val content: Color,
    val meta: Color,
    val border: Color,
    val dashed: Boolean,
)

@Composable
private fun bubbleLook(
    own: Boolean,
    deleted: Boolean,
): BubbleLook {
    val colors = NhaTheme.colors
    return when {
        deleted -> BubbleLook(Color.Transparent, colors.mutedForeground, colors.subtleForeground, colors.input, dashed = true)
        own -> BubbleLook(colors.brand, colors.brandForeground, colors.brandForeground, Color.Transparent, dashed = false)
        else -> BubbleLook(colors.card, colors.foreground, colors.subtleForeground, colors.border, dashed = false)
    }
}

/** The bubble's fill and border; a deleted message's border is dashed, as the design's placeholder. */
private fun Modifier.bubbleSurface(
    look: BubbleLook,
    shape: RoundedCornerShape,
): Modifier =
    if (look.dashed) {
        drawBehind {
            val width = NhaBorderWidth.borderWidth.toPx()
            val dash = NhaSpacing.space1.toPx()
            drawRoundRect(
                color = look.border,
                cornerRadius = CornerRadius(NhaRadius.lg.toPx()),
                style = Stroke(width = width, pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash))),
            )
        }
    } else {
        background(look.fill, shape).border(NhaBorderWidth.borderWidth, look.border, shape)
    }

/**
 * A stored text with each mention as `@Name`: on the subtle accent in another's bubble, underlined in the
 * viewer's own, and bold where it mentions the viewer (design-system 0014).
 */
@Composable
private fun messageText(
    text: String,
    own: Boolean,
    viewerId: String?,
    nameOf: (memberId: String) -> String,
): AnnotatedString {
    val colors = NhaTheme.colors
    val mention =
        if (own) {
            SpanStyle(color = colors.brandForeground, textDecoration = TextDecoration.Underline, fontWeight = NhaFontWeight.weightSemibold)
        } else {
            SpanStyle(color = colors.brandSubtleForeground, background = colors.brandSubtle, fontWeight = NhaFontWeight.weightMedium)
        }
    return buildAnnotatedString {
        parseMessageText(text).forEach { segment ->
            when (segment) {
                is MessageSegment.Text -> {
                    append(segment.text)
                }

                is MessageSegment.Mention -> {
                    val style = if (segment.memberId == viewerId) mention.copy(fontWeight = FontWeight.Bold) else mention
                    withStyle(style) { append("@" + nameOf(segment.memberId)) }
                }
            }
        }
    }
}

/** The quote of the message replied to: its author over its start, or "Message deleted"; a tap jumps to it. */
@Composable
private fun Quote(
    quote: ReplyQuote,
    own: Boolean,
    nameOf: (memberId: String) -> String,
    onOpen: () -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = NhaTheme.colors
    val name = nameOf(quote.authorId)
    val bar = if (own) colors.brandForeground else colors.brand
    val content = if (own) colors.brandForeground else colors.mutedForeground
    val shape = RoundedCornerShape(NhaRadius.md)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val fill =
        when {
            pressed -> colors.accentPressed
            own -> colors.brandHover
            else -> colors.muted
        }
    Column(
        modifier =
            Modifier
                .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1Point5)
                .nhaFocusRing(interactionSource, shape)
                .background(fill, shape)
                // The pressed fill is its indication, as the design system's buttons shade theirs. The quote
                // takes the bubble's long-press too, which its own click handling would otherwise swallow.
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    onClickLabel = stringResource(Res.string.chat_reply_go_to, name),
                    role = Role.Button,
                    onLongClick = onLongPress,
                    onClick = onOpen,
                ).drawBehind {
                    val width = (NhaSpacing.space0Point5 + NhaBorderWidth.borderWidth).toPx()
                    drawRect(bar, size = size.copy(width = width))
                }.padding(horizontal = NhaSpacing.space2Point5, vertical = NhaSpacing.space1Point5),
    ) {
        Text(
            text = name,
            style = NhaTheme.typography.bodySm.copy(fontWeight = NhaFontWeight.weightSemibold),
            color = if (own) content else colors.foreground,
        )
        Text(
            text = quotePreview(quote, nameOf),
            style = NhaTheme.typography.bodySm,
            color = content,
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
    return when {
        quote.deleted || text == null -> stringResource(Res.string.chat_messages_deleted)
        text.isNotEmpty() -> plainMessageText(text, nameOf)
        quote.fileCount == 1 && quote.firstFileName != null -> quote.firstFileName
        else -> pluralStringResource(Res.plurals.chat_files_count, quote.fileCount, quote.fileCount)
    }
}

/** "edited" and the time, at the bubble's end. */
@Composable
private fun TimeLine(
    time: String,
    edited: Boolean,
    color: Color,
    modifier: Modifier,
) {
    Row(
        modifier = modifier.padding(top = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (edited) Text(text = stringResource(Res.string.chat_messages_edited), style = NhaTheme.typography.caption, color = color)
        Text(text = time, style = NhaTheme.typography.mono, color = color)
    }
}

/** The reactions under a bubble, one chip per emoji with its count, the viewer's own selected. */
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

/** "Seen by" and the avatars of who read up to this message; one description, "Seen by Anna, Tomek". */
@Composable
private fun SeenBy(
    members: List<ChatMember>,
    modifier: Modifier,
) {
    val description = stringResource(Res.string.chat_messages_seen_by, members.joinToString(", ") { it.displayName })
    Row(
        modifier = modifier.padding(top = NhaSpacing.space1).clearAndSetSemantics { contentDescription = description },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(Res.string.chat_messages_seen),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.subtleForeground,
        )
        AvatarStack(
            members = members.map { AvatarStackMember(name = it.displayName, color = memberColor(it.colour), photoUrl = it.avatarUrl) },
        )
    }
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
            modifier = Modifier.padding(start = NhaSpacing.space2).alpha((offset.value / threshold).coerceIn(0f, 1f)),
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
