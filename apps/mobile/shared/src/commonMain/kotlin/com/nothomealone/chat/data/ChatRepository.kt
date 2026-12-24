package com.nothomealone.chat.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AddChatMembersRequest
import com.nothomealone.api.models.CreateChatPrivateRoomRequest
import com.nothomealone.api.models.CreateChatRoomRequest
import com.nothomealone.api.models.EditChatMessageRequest
import com.nothomealone.api.models.MarkChatConversationReadRequest
import com.nothomealone.api.models.OpenChatDirectMessageRequest
import com.nothomealone.api.models.PostChatMessageRequest
import com.nothomealone.api.models.PostChatMessageRequestLink
import com.nothomealone.api.models.RenameChatConversationRequest
import com.nothomealone.api.models.VoteInChatPollRequest
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.links.StoredLink
import com.nothomealone.members.Member
import com.nothomealone.members.MembersQueries
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notifications.NotificationQueries
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/**
 * Chat (docs/chat/spec.md) through the QueryCache, in memory only (docs/mobile-app/decisions/0006): the
 * conversations, each one's messages, pins and read positions, the members and the unread count. A live
 * event invalidates what it makes out of date ([com.nothomealone.chat.ChatModuleEntry]); a change made
 * here invalidates what it changes, and the screens showing it load again.
 */
interface ChatRepository {
    /** The conversations the member sees, as the server orders them ([conversationRowsOf] orders the list). */
    val conversations: Flow<LoadState<List<Conversation>>>

    /** One conversation, with what the member may do in it; a private one they aren't in fails as not found. */
    fun conversation(conversationId: String): Flow<LoadState<Conversation>>

    /**
     * The conversation's newest [pages] pages of [MESSAGES_PAGE_SIZE] messages, loaded again whole on each
     * invalidation, so a change keeps as many as were shown. Scrolling to the oldest asks for one more page
     * and calls [refreshMessages].
     */
    fun messages(
        conversationId: String,
        pages: () -> Int,
    ): Flow<LoadState<ConversationMessages>>

    /** The conversation's pinned messages, the latest pinned first. */
    fun pins(conversationId: String): Flow<LoadState<List<Pin>>>

    /** Where each member of the conversation read up to; one who read nothing has none. */
    fun readPositions(conversationId: String): Flow<LoadState<List<ReadPosition>>>

    /** Every member of the family, removed ones too, which messages and conversations name. */
    val members: Flow<LoadState<List<Member>>>

    /**
     * Loads [members] again when chat meets an id of [memberIds] it isn't in, at most once for each id
     * ([MemberReloads]), so a member a missed `members-changed` event left out is named after all.
     */
    suspend fun reloadMembersFor(memberIds: Set<String>)

    /** The signed-in member's id; null while signed out. */
    val viewerId: Flow<String?>

    /** The member's unread messages over every conversation, which the Chat tab shows; 0 until loaded. */
    val unreadCount: Flow<Int>

    suspend fun refreshConversations()

    suspend fun refreshConversation(conversationId: String)

    suspend fun refreshMessages(conversationId: String)

    suspend fun refreshPins(conversationId: String)

    suspend fun refreshMembers()

    /**
     * Finds messages by their text on the server, newest first, a page at a time: in one conversation, or in
     * every one the member sees when [conversationId] is null. Not cached, as each text typed asks anew.
     */
    suspend fun searchMessages(
        query: String,
        conversationId: String? = null,
        cursor: String? = null,
    ): FoundMessages

    /**
     * The conversation's files on the server, the newest message's first, a page at a time: those whose name
     * matches [query], and of one [group], when given. Not cached.
     */
    suspend fun files(
        conversationId: String,
        group: ConversationFileGroup? = null,
        query: String? = null,
        cursor: String? = null,
    ): ConversationFiles

    /** Makes a family room, which everyone with view sees. */
    suspend fun createRoom(name: String): Conversation

    /** Makes a private room with the member and [memberIds]. */
    suspend fun createPrivateRoom(
        name: String,
        memberIds: List<String>,
    ): Conversation

    /** The member's direct message with [memberId], made when they have none. */
    suspend fun openDirectMessage(memberId: String): Conversation

    suspend fun renameConversation(
        conversationId: String,
        name: String,
    )

    /** Deletes a room with its messages. */
    suspend fun deleteConversation(conversationId: String)

    /** Adds members to a private room. */
    suspend fun addMembers(
        conversationId: String,
        memberIds: List<String>,
    )

    /** Leaves a private room. */
    suspend fun leaveConversation(conversationId: String)

    /**
     * Posts [text], mentions as tokens, with the uploaded files of [fileIds] in their order and the [link] to
     * another module's item, as a reply to [replyToId] when given. The text may be empty when there are files
     * or a link.
     */
    suspend fun postMessage(
        conversationId: String,
        text: String,
        replyToId: String?,
        fileIds: List<String> = emptyList(),
        link: StoredLink? = null,
    ): Message

    /** Posts [poll] as a message whose text is its question. */
    suspend fun postPoll(
        conversationId: String,
        poll: NewPoll,
    ): Message

    /** Sets the member's whole vote in the message's poll: every option they choose, or none to take it back. */
    suspend fun voteInPoll(
        conversationId: String,
        messageId: String,
        optionIds: Set<String>,
    )

    /** Closes the message's poll for good. */
    suspend fun closePoll(
        conversationId: String,
        messageId: String,
    )

    suspend fun editMessage(
        conversationId: String,
        messageId: String,
        text: String,
    )

    suspend fun deleteMessage(
        conversationId: String,
        messageId: String,
    )

    /** Gives [emoji] to the message, or takes it off ([given] false). */
    suspend fun setReaction(
        conversationId: String,
        messageId: String,
        emoji: String,
        given: Boolean,
    )

    suspend fun setPinned(
        conversationId: String,
        messageId: String,
        pinned: Boolean,
    )

    /** Tells the conversation's others the member is typing, at most once every [TYPING_SEND_INTERVAL]. */
    suspend fun sendTyping(conversationId: String)

    /** Moves the member's read position in the conversation to [messageId]. */
    suspend fun markRead(
        conversationId: String,
        messageId: String,
    ): MarkedRead
}

/** How many messages one page holds, as the server pages them. */
const val MESSAGES_PAGE_SIZE: Int = 50

/** Chat's QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object ChatQueries {
    const val ROOT = ModuleKeys.CHAT
    const val CONVERSATIONS = "$ROOT/conversations"
    const val UNREAD_COUNT = "$ROOT/unread-count"

    /** Every conversation's own key, whatever its id; the ones below likewise. */
    const val CONVERSATION = "$ROOT/conversation"
    const val MESSAGES = "$ROOT/messages"
    const val PINS = "$ROOT/pins"
    const val READ_POSITIONS = "$ROOT/read-positions"

    fun conversation(conversationId: String): String = "$CONVERSATION/$conversationId"

    fun messages(conversationId: String): String = "$MESSAGES/$conversationId"

    fun pins(conversationId: String): String = "$PINS/$conversationId"

    fun readPositions(conversationId: String): String = "$READ_POSITIONS/$conversationId"
}

class ApiChatRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val session: StateFlow<SessionState>,
    private val typingThrottle: TypingThrottle,
    membersRepository: MembersRepository,
) : ChatRepository {
    // Made once, as the bar collects them again on recomposition (ModuleEntry.unreadCount).
    override val conversations: Flow<LoadState<List<Conversation>>> =
        queryCache.observe(ChatQueries.CONVERSATIONS) {
            signedInApi
                .api()
                .listChatConversations()
                .body()
                .conversations
                .map { it.toConversation() }
        }

    override val members: Flow<LoadState<List<Member>>> = membersRepository.members

    // Made once, as the repository is, so each unknown id loads the members again once in the app's life.
    private val memberReloads = MemberReloads(::refreshMembers)

    override suspend fun reloadMembersFor(memberIds: Set<String>) = memberReloads.reloadFor(memberIds)

    override val viewerId: Flow<String?> = session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged()

    override val unreadCount: Flow<Int> =
        queryCache
            .observe(ChatQueries.UNREAD_COUNT) {
                signedInApi
                    .api()
                    .getChatUnreadCount()
                    .body()
                    .count
                    .toInt()
            }.map { state -> (state as? LoadState.Content)?.data ?: 0 }
            .distinctUntilChanged()

    override fun conversation(conversationId: String): Flow<LoadState<Conversation>> =
        queryCache.observe(ChatQueries.conversation(conversationId)) {
            signedInApi
                .api()
                .getChatConversation(conversationId)
                .body()
                .toConversation()
        }

    override fun messages(
        conversationId: String,
        pages: () -> Int,
    ): Flow<LoadState<ConversationMessages>> =
        queryCache.observe(ChatQueries.messages(conversationId)) { loadPages(conversationId, pages()) }

    override fun pins(conversationId: String): Flow<LoadState<List<Pin>>> =
        queryCache.observe(ChatQueries.pins(conversationId)) {
            val origin = origin()
            signedInApi
                .api()
                .listChatPins(conversationId)
                .body()
                .pins
                .map { it.toPin(origin) }
        }

    override fun readPositions(conversationId: String): Flow<LoadState<List<ReadPosition>>> =
        queryCache.observe(ChatQueries.readPositions(conversationId)) {
            signedInApi
                .api()
                .listChatReadPositions(conversationId)
                .body()
                .readPositions
                .map { it.toReadPosition() }
        }

    override suspend fun refreshConversations() = queryCache.refresh(ChatQueries.CONVERSATIONS)

    override suspend fun refreshConversation(conversationId: String) = queryCache.refresh(ChatQueries.conversation(conversationId))

    override suspend fun refreshMessages(conversationId: String) = queryCache.refresh(ChatQueries.messages(conversationId))

    override suspend fun refreshPins(conversationId: String) = queryCache.refresh(ChatQueries.pins(conversationId))

    override suspend fun refreshMembers() = queryCache.refresh(MembersQueries.MEMBERS)

    /** The newest [pages] pages, oldest message first; the server pages from the newest, each page newest first. */
    private suspend fun loadPages(
        conversationId: String,
        pages: Int,
    ): ConversationMessages {
        val api = signedInApi.api()
        val origin = origin()
        val newestFirst = mutableListOf<Message>()
        var cursor: String? = null
        for (page in 0 until pages.coerceAtLeast(1)) {
            val loaded = api.listChatMessages(conversationId, cursor).body()
            loaded.messages.mapTo(newestFirst) { it.toMessage(origin) }
            cursor = loaded.nextCursor ?: break
        }
        return ConversationMessages(messages = newestFirst.asReversed().toList(), hasOlder = cursor != null)
    }

    override suspend fun searchMessages(
        query: String,
        conversationId: String?,
        cursor: String?,
    ): FoundMessages =
        signedInApi
            .api()
            .searchChatMessages(query = query, conversationId = conversationId, cursor = cursor)
            .body()
            .toFoundMessages(origin())

    override suspend fun files(
        conversationId: String,
        group: ConversationFileGroup?,
        query: String?,
        cursor: String?,
    ): ConversationFiles =
        signedInApi
            .api()
            .listChatFiles(conversationId = conversationId, query = query, group = group?.toApi(), cursor = cursor)
            .body()
            .toConversationFiles(origin())

    private fun ConversationFileGroup.toApi(): DefaultApi.GroupListChatFiles =
        when (this) {
            ConversationFileGroup.PhotosAndVideos -> DefaultApi.GroupListChatFiles.photosMinusAndMinusVideos
            ConversationFileGroup.OtherFiles -> DefaultApi.GroupListChatFiles.otherMinusFiles
        }

    override suspend fun createRoom(name: String): Conversation =
        signedInApi
            .api()
            .createChatRoom(CreateChatRoomRequest(name))
            .body()
            .toConversation()
            .also { invalidateConversations() }

    override suspend fun createPrivateRoom(
        name: String,
        memberIds: List<String>,
    ): Conversation =
        signedInApi
            .api()
            .createChatPrivateRoom(CreateChatPrivateRoomRequest(name, memberIds))
            .body()
            .toConversation()
            .also { invalidateConversations() }

    override suspend fun openDirectMessage(memberId: String): Conversation {
        val conversation =
            signedInApi
                .api()
                .openChatDirectMessage(OpenChatDirectMessageRequest(memberId))
                .body()
                .toConversation()
        // It opens at once on the server's answer, without loading it again.
        queryCache.put(ChatQueries.conversation(conversation.id), conversation)
        invalidateConversations()
        return conversation
    }

    override suspend fun renameConversation(
        conversationId: String,
        name: String,
    ) {
        val conversation =
            signedInApi
                .api()
                .renameChatConversation(conversationId, RenameChatConversationRequest(name))
                .body()
                .toConversation()
        queryCache.put(ChatQueries.conversation(conversationId), conversation)
        invalidateConversations()
    }

    override suspend fun deleteConversation(conversationId: String) {
        // Its own keys are left alone: loaded again, they would show it as not found before its screen closes.
        signedInApi.api().deleteChatConversation(conversationId)
        invalidateConversations()
    }

    override suspend fun addMembers(
        conversationId: String,
        memberIds: List<String>,
    ) {
        val conversation =
            signedInApi
                .api()
                .addChatMembers(conversationId, AddChatMembersRequest(memberIds))
                .body()
                .toConversation()
        queryCache.put(ChatQueries.conversation(conversationId), conversation)
        invalidateConversations()
        queryCache.invalidate(ChatQueries.readPositions(conversationId))
    }

    override suspend fun leaveConversation(conversationId: String) {
        signedInApi.api().leaveChatConversation(conversationId)
        invalidateConversations()
    }

    override suspend fun postMessage(
        conversationId: String,
        text: String,
        replyToId: String?,
        fileIds: List<String>,
        link: StoredLink?,
    ): Message =
        signedInApi
            .api()
            .postChatMessage(
                conversationId,
                PostChatMessageRequest(
                    text = text,
                    fileIds = fileIds.ifEmpty { null },
                    replyToId = replyToId,
                    link = link?.let { PostChatMessageRequestLink(module = it.module, itemId = it.itemId) },
                ),
            ).body()
            .toMessage(origin())
            .also { invalidateMessages(conversationId) }

    override suspend fun postPoll(
        conversationId: String,
        poll: NewPoll,
    ): Message =
        signedInApi
            .api()
            .postChatMessage(conversationId, PostChatMessageRequest(text = poll.question, poll = poll.toApi()))
            .body()
            .toMessage(origin())
            .also { invalidateMessages(conversationId) }

    override suspend fun voteInPoll(
        conversationId: String,
        messageId: String,
        optionIds: Set<String>,
    ) {
        signedInApi.api().voteInChatPoll(messageId, VoteInChatPollRequest(optionIds.toList()))
        invalidatePoll(conversationId)
    }

    override suspend fun closePoll(
        conversationId: String,
        messageId: String,
    ) {
        signedInApi.api().closeChatPoll(messageId)
        invalidatePoll(conversationId)
    }

    override suspend fun editMessage(
        conversationId: String,
        messageId: String,
        text: String,
    ) {
        signedInApi.api().editChatMessage(messageId, EditChatMessageRequest(text))
        invalidateMessages(conversationId)
        // A pinned message's text shows in the pins too.
        queryCache.invalidate(ChatQueries.pins(conversationId))
    }

    override suspend fun deleteMessage(
        conversationId: String,
        messageId: String,
    ) {
        signedInApi.api().deleteChatMessage(messageId)
        invalidateMessages(conversationId)
        queryCache.invalidate(ChatQueries.pins(conversationId))
        queryCache.invalidate(ChatQueries.conversation(conversationId))
        queryCache.invalidate(ChatQueries.UNREAD_COUNT)
    }

    override suspend fun setReaction(
        conversationId: String,
        messageId: String,
        emoji: String,
        given: Boolean,
    ) {
        val api = signedInApi.api()
        if (given) api.addChatReaction(messageId, emoji) else api.removeChatReaction(messageId, emoji)
        queryCache.invalidate(ChatQueries.messages(conversationId))
    }

    override suspend fun setPinned(
        conversationId: String,
        messageId: String,
        pinned: Boolean,
    ) {
        val api = signedInApi.api()
        if (pinned) api.pinChatMessage(messageId) else api.unpinChatMessage(messageId)
        queryCache.invalidate(ChatQueries.messages(conversationId))
        queryCache.invalidate(ChatQueries.pins(conversationId))
        queryCache.invalidate(ChatQueries.conversation(conversationId))
    }

    override suspend fun sendTyping(conversationId: String) {
        if (typingThrottle.mayTell(conversationId)) signedInApi.api().sendChatTyping(conversationId)
    }

    override suspend fun markRead(
        conversationId: String,
        messageId: String,
    ): MarkedRead {
        val answer =
            signedInApi
                .api()
                .markChatConversationRead(conversationId, MarkChatConversationReadRequest(messageId))
                .body()
        // The conversation screen keeps its "New messages" line however its conversation loads again.
        queryCache.invalidate(ChatQueries.conversation(conversationId))
        invalidateConversations()
        // Reading marks its notifications read too.
        queryCache.invalidate(NotificationQueries.ROOT)
        return MarkedRead(answer.lastReadMessageId, answer.unreadCount.toInt())
    }

    /** The list, whose names, members and order a change makes out of date, and the unread count over it. */
    private fun invalidateConversations() {
        queryCache.invalidate(ChatQueries.CONVERSATIONS)
        queryCache.invalidate(ChatQueries.UNREAD_COUNT)
    }

    /** The conversation's messages, and the list, which its latest message orders. */
    private fun invalidateMessages(conversationId: String) {
        queryCache.invalidate(ChatQueries.messages(conversationId))
        queryCache.invalidate(ChatQueries.readPositions(conversationId))
        queryCache.invalidate(ChatQueries.CONVERSATIONS)
    }

    /** A poll's message, which may be pinned too. */
    private fun invalidatePoll(conversationId: String) {
        queryCache.invalidate(ChatQueries.messages(conversationId))
        queryCache.invalidate(ChatQueries.pins(conversationId))
    }

    /** The signed-in server's origin, which makes the paths of photos and files whole URLs. */
    private fun origin(): String = (session.value as? SessionState.SignedIn ?: throw NotSignedInException()).server.origin
}
