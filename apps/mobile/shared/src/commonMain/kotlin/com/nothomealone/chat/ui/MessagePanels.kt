package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.PollOption
import com.nothomealone.chat.ui.components.ReactionGroup
import com.nothomealone.chat.ui.components.quickReactions
import com.nothomealone.chat.ui.components.reactionEmoji
import com.nothomealone.chat.ui.components.reactionOf
import com.nothomealone.chat.ui.poll.closePollPanel
import com.nothomealone.chat.ui.poll.pickDatePanel
import com.nothomealone.chat.ui.poll.whoVotedPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_copy
import com.nothomealone.resources.chat_messages_delete_body
import com.nothomealone.resources.chat_messages_delete_title
import com.nothomealone.resources.chat_messages_edit
import com.nothomealone.resources.chat_messages_pin
import com.nothomealone.resources.chat_messages_reply
import com.nothomealone.resources.chat_messages_unpin
import com.nothomealone.resources.chat_poll_close
import com.nothomealone.resources.chat_reactions_label
import com.nothomealone.resources.chat_reactions_more
import com.nothomealone.resources.chat_reactions_title
import com.nothomealone.resources.chat_screens_delete_message
import com.nothomealone.resources.chat_screens_needs_connection
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_reply
import com.nothomealone.resources.ic_smile_plus
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.EmojiButton
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource

/** What a message's options do: the screen wires them to [ConversationViewModel]; tests pass only those they follow. */
internal class MessageActions(
    val onReply: (Message) -> Unit = {},
    val onCopy: (Message) -> Unit = {},
    val onTogglePin: (Message) -> Unit = {},
    val onEdit: (Message) -> Unit = {},
    val onDelete: (Message) -> Unit = {},
    val onToggleReaction: (Message, emoji: String) -> Unit = { _, _ -> },
    val onClosePoll: (Message) -> Unit = {},
    /** The date picked on a tie, which the event is on. */
    val onPickDate: (Message, PollOption) -> Unit = { _, _ -> },
)

/** The emoji the viewer gave the message, shown selected. */
internal fun reactedBy(
    message: Message,
    viewerId: String?,
): Set<String> =
    message.reactions
        .filter { viewerId != null && viewerId in it.memberIds }
        .map { it.emoji }
        .toSet()

/** Which of one message's panels is open. */
internal enum class MessagePanel { Options, Reactions, Delete, WhoVoted, ClosePoll, PickDate }

/** The message a panel is about, as the panel shows and allows it. */
internal class MessageInPanel(
    val message: Message,
    /** Its author's name, the panel's title. */
    val author: String,
    /** When it was sent, under the title: a grouped message shows it nowhere else. */
    val sentAt: String,
    /** The emoji the viewer gave it. */
    val given: Set<String>,
    /** Whether the member may write in the conversation, which replying and editing need. */
    val mayWrite: Boolean,
    /** Offline, only what works without a connection shows, and the panel says why. */
    val needsConnection: Boolean,
    /** Who voted in its poll, and the day its dates are told against. */
    val people: MessagePeople,
    val today: LocalDate,
)

/**
 * The open one of a message's panels: its options, every reaction, the questions before deleting it or closing its
 * poll, which can't be undone, and its poll's votes or tied dates. The options hold only what the member may do with
 * it. Null for a poll's panel on a message without one.
 */
@Composable
internal fun messagePanel(
    panel: MessagePanel,
    about: MessageInPanel,
    actions: MessageActions,
    onPanel: (MessagePanel?) -> Unit,
): DockPanel? {
    val close = { onPanel(null) }
    val message = about.message
    val poll = message.poll
    return when (panel) {
        MessagePanel.Options -> {
            messageOptionsPanel(about, actions, onPanel)
        }

        MessagePanel.Reactions -> {
            reactionsPanel(
                given = about.given,
                onPick = { emoji ->
                    close()
                    actions.onToggleReaction(message, emoji)
                },
                onClose = { onPanel(MessagePanel.Options) },
            )
        }

        MessagePanel.Delete -> {
            questionPanel(
                key = "message-delete",
                title = stringResource(Res.string.chat_messages_delete_title),
                text = stringResource(Res.string.chat_messages_delete_body),
                act = stringResource(Res.string.chat_screens_delete_message),
                onAct = {
                    close()
                    actions.onDelete(message)
                },
                onClose = close,
            )
        }

        MessagePanel.WhoVoted -> {
            poll?.let { whoVotedPanel(message.text, it, about.people, about.today, onClose = close) }
        }

        MessagePanel.ClosePoll -> {
            poll?.let { closePollPanel(onClosePoll = { actions.onClosePoll(message) }, onClose = close) }
        }

        MessagePanel.PickDate -> {
            poll?.let {
                pickDatePanel(message.text, it, about.today, onPick = { date ->
                    actions.onPickDate(message, date)
                }, onClose = close)
            }
        }
    }
}

@Composable
private fun messageOptionsPanel(
    about: MessageInPanel,
    actions: MessageActions,
    onPanel: (MessagePanel?) -> Unit,
): DockPanel {
    val message = about.message
    val online = !about.needsConnection
    return DockPanel(key = "message-options", title = about.author, onClose = { onPanel(null) }) {
        PanelTitle(about.author, supporting = about.sentAt)
        if (online && message.can.react) {
            QuickReactionsRow(
                given = about.given,
                onPick = { emoji ->
                    onPanel(null)
                    actions.onToggleReaction(message, emoji)
                },
                onMore = closeThen { onPanel(MessagePanel.Reactions) },
            )
        }
        val tiles =
            buildList {
                if (about.mayWrite && message.can.reply) {
                    add(
                        OptionTile(
                            label = stringResource(Res.string.chat_messages_reply),
                            icon = Res.drawable.ic_reply,
                            onClick = closeThen { actions.onReply(message) },
                        ),
                    )
                }
                if (message.text.isNotBlank()) {
                    add(
                        OptionTile(
                            label = stringResource(Res.string.chat_messages_copy),
                            icon = Res.drawable.ic_copy,
                            onClick = closeThen { actions.onCopy(message) },
                        ),
                    )
                }
                if (online && message.can.pin) {
                    val pinned = message.pinned != null
                    add(
                        OptionTile(
                            label = stringResource(if (pinned) Res.string.chat_messages_unpin else Res.string.chat_messages_pin),
                            icon = if (pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                            onClick = closeThen { actions.onTogglePin(message) },
                        ),
                    )
                }
                if (online && about.mayWrite && message.can.edit && message.poll == null) {
                    add(
                        OptionTile(
                            label = stringResource(Res.string.chat_messages_edit),
                            icon = Res.drawable.ic_pencil,
                            onClick = closeThen { actions.onEdit(message) },
                        ),
                    )
                }
            }
        if (tiles.isNotEmpty()) OptionTiles(tiles)
        // Not only while the member may write: a poll can be closed in a closed direct message too.
        if (online && message.poll?.can?.close == true) {
            OptionRow(
                text = stringResource(Res.string.chat_poll_close),
                icon = Res.drawable.ic_lock,
                onClick = closeThen { onPanel(MessagePanel.ClosePoll) },
            )
        }
        if (online && message.can.delete) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_delete_message),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { onPanel(MessagePanel.Delete) },
                destructive = true,
            )
        }
        if (!online) PanelText(stringResource(Res.string.chat_screens_needs_connection))
    }
}

/** The six quick reactions and More, spread over the panel: seven of 48 dp just fit a 360 dp phone. */
@Composable
private fun QuickReactionsRow(
    given: Set<String>,
    onPick: (emoji: String) -> Unit,
    onMore: () -> Unit,
) {
    val label = stringResource(Res.string.chat_reactions_label)
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .semantics {
                    contentDescription = label
                    isTraversalGroup = true
                }.padding(horizontal = NhaSpacing.space1)
                .padding(bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        quickReactions.forEach { emoji ->
            val name = reactionOf(emoji)?.let { stringResource(it.name) } ?: emoji
            EmojiButton(emoji = emoji, name = name, selected = emoji in given, onClick = { onPick(emoji) })
        }
        IconButton(icon = Res.drawable.ic_smile_plus, contentDescription = stringResource(Res.string.chat_reactions_more), onClick = onMore)
    }
}

/** Every reaction under its group's label; closing it returns to the message's options. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun reactionsPanel(
    given: Set<String>,
    onPick: (emoji: String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_reactions_title)
    return DockPanel(key = "message-reactions", title = title, onClose = onClose) {
        PanelTitle(title)
        ReactionGroup.entries.forEach { group ->
            PanelLabel(stringResource(group.title))
            FlowRow(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space1)) {
                reactionEmoji.filter { it.group == group }.forEach { reaction ->
                    EmojiButton(
                        emoji = reaction.emoji,
                        name = stringResource(reaction.name),
                        selected = reaction.emoji in given,
                        onClick = { onPick(reaction.emoji) },
                    )
                }
            }
        }
    }
}
