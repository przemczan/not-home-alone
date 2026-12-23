package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_list_no_match
import com.nothomealone.resources.chat_list_people
import com.nothomealone.resources.chat_list_rooms
import com.nothomealone.resources.chat_list_title
import com.nothomealone.resources.chat_screens_make_room_called
import com.nothomealone.resources.chat_screens_notification_settings
import com.nothomealone.resources.chat_screens_search_messages_for
import com.nothomealone.resources.chat_screens_view_all
import com.nothomealone.resources.chat_screens_view_unread
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_message_square_dot
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.flow.map
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** Which chats show. */
internal enum class ChatsFilter {
    All,
    Unread,
    Rooms,
    People,
    ;

    fun shows(conversation: Conversation): Boolean =
        when (this) {
            All -> true
            Unread -> conversation.unreadCount > 0
            Rooms -> conversation.kind != ConversationKind.Direct
            People -> conversation.kind == ConversationKind.Direct
        }
}

private class FilterTile(
    val filter: ChatsFilter,
    val label: StringResource,
    val icon: DrawableResource,
)

private val FilterTiles =
    listOf(
        FilterTile(ChatsFilter.All, Res.string.chat_screens_view_all, Res.drawable.ic_message_circle),
        FilterTile(ChatsFilter.Unread, Res.string.chat_screens_view_unread, Res.drawable.ic_message_square_dot),
        FilterTile(ChatsFilter.Rooms, Res.string.chat_list_rooms, Res.drawable.ic_users),
        FilterTile(ChatsFilter.People, Res.string.chat_list_people, Res.drawable.ic_user),
    )

/** The dots' panel: which chats show, then chat's notification settings. */
@Composable
internal fun chatsOptionsPanel(
    filter: ChatsFilter,
    onFilter: (ChatsFilter) -> Unit,
    onOpenNotificationSettings: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_list_title)

    fun closeThen(act: () -> Unit): () -> Unit =
        {
            onClose()
            act()
        }
    val tiles =
        FilterTiles.map { tile ->
            OptionTile(
                label = stringResource(tile.label),
                icon = tile.icon,
                selected = tile.filter == filter,
                onClick = closeThen { onFilter(tile.filter) },
            )
        }
    return DockPanel(key = "chats-options", title = title, onClose = onClose) {
        PanelTitle(title)
        OptionTiles(tiles)
        OptionRow(
            text = stringResource(Res.string.chat_screens_notification_settings),
            icon = Res.drawable.ic_settings,
            onClick = closeThen(onOpenNotificationSettings),
        )
    }
}

/**
 * Over the field while the member types: the chats [found] by name, then searching the messages, then making a room
 * called that. The last two are away when null.
 */
@Composable
internal fun chatsFoundPanel(
    title: String,
    text: String,
    found: List<ConversationRow>,
    row: @Composable (ConversationRow) -> Unit,
    onSearchMessages: ((String) -> Unit)?,
    onMakeRoom: ((String) -> Unit)?,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(key = "chats-found", title = title, onClose = onClose, keepsTyping = true) {
        found.forEach { row(it) }
        if (onSearchMessages != null) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_search_messages_for, text),
                icon = Res.drawable.ic_search,
                onClick = { onSearchMessages(text) },
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.chat_list_no_match, text))
        }
        if (onMakeRoom != null) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_make_room_called, text),
                icon = Res.drawable.ic_plus,
                onClick = { onMakeRoom(text) },
            )
        }
    }
