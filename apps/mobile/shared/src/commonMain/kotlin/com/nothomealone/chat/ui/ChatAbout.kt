package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_conversation_back_to_chat
import com.nothomealone.resources.chat_conversation_gone
import com.nothomealone.resources.chat_conversation_gone_body
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_ban
import com.nothomealone.states.OfflineState
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.offlineStatus
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/** What every screen inside one chat knows of it: the chat, the family's members, and whether the phone is offline. */
data class ChatAbout(
    val conversation: LoadState<Conversation> = LoadState.Loading,
    val people: LoadState<List<Member>> = LoadState.Loading,
    val viewerId: String? = null,
    val offline: Boolean = false,
) {
    val loaded: Conversation? get() = (conversation as? LoadState.Content)?.data

    /** Every member of the family, removed ones too; empty until loaded. */
    val members: List<Member> get() = (people as? LoadState.Content)?.data.orEmpty()

    /** It was deleted, or the viewer is no longer in it. */
    val gone: Boolean get() = conversation.isNotFound()
}

/** What the screens inside the chat [conversationId] know of it. */
internal fun chatAbout(
    repository: ChatRepository,
    offlineState: OfflineState,
    conversationId: String,
): Flow<ChatAbout> =
    combine(
        repository.conversation(conversationId),
        repository.members,
        repository.viewerId,
        offlineState.offline.map { it != null },
        ::ChatAbout,
    )

/** The chat's name; empty until it is loaded. */
@Composable
internal fun ChatAbout.name(): String = loaded?.let { conversationName(it, members, viewerId) }.orEmpty()

/** "General · 48 files": which chat the screen is about and what of it, or either alone while the other isn't known. */
@Composable
internal fun ChatAbout.status(detail: String?): ScreenStatus =
    ScreenStatus(listOfNotNull(name().ifEmpty { null }, detail).joinToString(" · "))

/** The status of a screen showing [content] of the chat: what is wrong with it first, then [detail]. */
@Composable
internal fun ChatAbout.status(
    content: LoadState<*>,
    detail: ScreenStatus,
    timeZone: TimeZone,
): ScreenStatus {
    val loadedAt = (content as? LoadState.Content)?.let { clockTime(it.loadedAt, timeZone) }
    return when {
        offline -> offlineStatus(asOf = loadedAt)
        content is LoadState.Error -> couldNotLoadStatus()
        content is LoadState.Content && content.staleError != null -> couldNotLoadStatus(asOf = loadedAt)
        else -> detail
    }
}

/** In the place of any screen of a chat that is gone; [title] is the screen's own. */
@Composable
internal fun GoneChatScreen(
    title: String,
    onBack: () -> Unit,
) = ScreenLayout(
    title = title,
    onBack = onBack,
    dock = { dock -> Dock(state = dock) { BackToChatsRow(onBack) } },
) { padding -> GoneMessage(padding) }

/** The chat was deleted, or the member is no longer in it. */
@Composable
internal fun GoneMessage(padding: PaddingValues) =
    ScreenMessage(
        icon = Res.drawable.ic_ban,
        title = stringResource(Res.string.chat_conversation_gone),
        text = stringResource(Res.string.chat_conversation_gone_body),
        padding = padding,
    )

/** The dock's row under a [GoneMessage]. */
@Composable
internal fun BackToChatsRow(onBack: () -> Unit) =
    DockButtonRow(
        text = stringResource(Res.string.chat_conversation_back_to_chat),
        onClick = onBack,
        icon = Res.drawable.ic_arrow_left,
        main = false,
    )
