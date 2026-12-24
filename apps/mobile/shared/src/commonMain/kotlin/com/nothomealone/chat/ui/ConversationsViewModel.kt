package com.nothomealone.chat.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.unknownMemberIds
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.members.Member
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The chats: making a room, a private room or opening a direct message, each of which then opens, and what a held
 * chat's options change. A failure comes back as a
 * [ChatNotice.Failed]. [mayStart] says whether the member has edit on chat, so may start conversations;
 * the server refuses it otherwise either way.
 */
class ConversationsViewModel(
    private val repository: ChatRepository,
    private val clock: Clock,
    appScope: AppScope,
    offlineState: OfflineState,
    mayStart: Flow<Boolean>,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val openedChannel = Channel<String>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The id of each conversation made or opened here, which the screen pushes at once. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    /** What a chat's options change. */
    val changes = ConversationChanges(repository, appScope, noticeChannel::send)

    val uiState: StateFlow<ConversationsUiState> =
        combine(
            repository.conversations,
            // The rows still show while the members fail to load, naming nobody.
            repository.members,
            repository.viewerId,
            mayStart,
            offlineState.offline.map { it != null },
        ) { conversations, members, viewerId, may, offline ->
            val loaded = (members as? LoadState.Content)?.data
            if (loaded != null) reloadUnknownMembers(conversations, loaded)
            ConversationsUiState(
                conversations = conversations,
                members = loaded.orEmpty(),
                viewerId = viewerId,
                mayStart = may,
                offline = offline,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationsUiState())

    /**
     * Loads the members again when a conversation's member (a direct message's partner) or its last message's
     * author is one the loaded list doesn't hold; the repository does it once for each id.
     */
    private fun reloadUnknownMembers(
        conversations: LoadState<List<Conversation>>,
        members: List<Member>,
    ) {
        val listed = (conversations as? LoadState.Content)?.data ?: return
        val named = listed.asSequence().flatMap { it.memberIds.asSequence() + listOfNotNull(it.lastMessage?.authorId) }
        val unknown = unknownMemberIds(named, members)
        if (unknown.isEmpty()) return
        viewModelScope.launch {
            try {
                repository.reloadMembersFor(unknown)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // A hint: the rows name nobody for that member meanwhile, as when the members fail to load.
            }
        }
    }

    /** Now, which the rows' times are told against. */
    fun now(): Instant = clock.now()

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshConversations()

    /** "Make the room" for everyone; the form checks there is a name. */
    fun onCreateRoom(name: String) = openOnceMade { repository.createRoom(name.trim()) }

    /** "Make the room" for its members only; the form checks there is a name and a member. */
    fun onCreatePrivateRoom(
        name: String,
        memberIds: List<String>,
    ) = openOnceMade { repository.createPrivateRoom(name.trim(), memberIds) }

    /** A member picked in New chat: their direct message, made when there is none yet. */
    fun onOpenDirectMessage(memberId: String) = openOnceMade { repository.openDirectMessage(memberId) }

    private fun openOnceMade(make: suspend () -> Conversation) =
        change {
            openedChannel.send(make().id)
        }

    private fun change(action: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ChatNotice.Failed(exception))
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationsUiState(
    val conversations: LoadState<List<Conversation>> = LoadState.Loading,
    /** Every member of the family, removed ones too; empty until loaded. */
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
    /** The member may start chats: the plus shows. */
    val mayStart: Boolean = false,
    val offline: Boolean = false,
) {
    val loaded: List<Conversation>? get() = (conversations as? LoadState.Content)?.data
}
