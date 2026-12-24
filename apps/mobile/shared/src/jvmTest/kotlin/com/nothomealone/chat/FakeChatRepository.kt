package com.nothomealone.chat

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.ConversationFileGroup
import com.nothomealone.chat.data.ConversationFiles
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.FoundMessages
import com.nothomealone.chat.data.LastMessage
import com.nothomealone.chat.data.MarkedRead
import com.nothomealone.chat.data.MemberReloads
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.data.NewPoll
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.PinMark
import com.nothomealone.chat.data.Poll
import com.nothomealone.chat.data.PollCan
import com.nothomealone.chat.data.PollOption
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.members.Member
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlin.time.Instant

/**
 * A [ChatRepository] the tests drive, in memory: every flow is a [MutableStateFlow] a test sets directly
 * ([conversationsState], [membersState], [viewerIdState], [unreadCountState], and per conversation
 * [conversationState], [messagesState], [pinsState], [readPositionsState]), each starting from [ChatStates].
 * Each call is recorded as a line in [calls], such as `createRoom Books`; [failure] makes every change throw
 * it instead. Changes apply to the flows as the server would answer: a room made joins the list, a message
 * posted joins its conversation's messages, and so on; times are [now].
 */
class FakeChatRepository(
    conversations: List<Conversation> = ChatStates.conversations,
    members: List<Member> = ChatStates.members,
    viewerId: String? = ChatStates.ANNA,
    var now: Instant = ChatStates.NOW,
) : ChatRepository {
    val conversationsState = MutableStateFlow<LoadState<List<Conversation>>>(LoadState.Content(conversations, LOADED_AT))
    val membersState = MutableStateFlow<LoadState<List<Member>>>(LoadState.Content(members, LOADED_AT))
    val viewerIdState = MutableStateFlow(viewerId)
    val unreadCountState = MutableStateFlow(conversations.sumOf { it.unreadCount })
    val calls = mutableListOf<String>()
    var failure: Exception? = null

    /** The page counts each conversation's messages were last asked for. */
    val pagesAsked = mutableMapOf<String, Int>()
    private val pagesOf = mutableMapOf<String, () -> Int>()

    private val conversationStates = mutableMapOf<String, MutableStateFlow<LoadState<Conversation>>>()
    private val messageStates = mutableMapOf<String, MutableStateFlow<LoadState<ConversationMessages>>>()
    private val pinStates = mutableMapOf<String, MutableStateFlow<LoadState<List<Pin>>>>()
    private val readPositionStates = mutableMapOf<String, MutableStateFlow<LoadState<List<ReadPosition>>>>()
    private var made = 0

    /** One conversation's own flow: the list's copy at first, or Error when it isn't in the list. */
    fun conversationState(conversationId: String): MutableStateFlow<LoadState<Conversation>> =
        conversationStates.getOrPut(conversationId) {
            val listed = listed().firstOrNull { it.id == conversationId }
            MutableStateFlow(listed?.let { LoadState.Content(it, LOADED_AT) } ?: LoadState.Error(NoSuchElementException(conversationId)))
        }

    fun messagesState(conversationId: String): MutableStateFlow<LoadState<ConversationMessages>> =
        messageStates.getOrPut(conversationId) {
            val messages = ChatStates.messages[conversationId] ?: ConversationMessages(emptyList(), hasOlder = false)
            MutableStateFlow(LoadState.Content(messages, LOADED_AT))
        }

    fun pinsState(conversationId: String): MutableStateFlow<LoadState<List<Pin>>> =
        pinStates.getOrPut(conversationId) { MutableStateFlow(LoadState.Content(ChatStates.pins[conversationId].orEmpty(), LOADED_AT)) }

    fun readPositionsState(conversationId: String): MutableStateFlow<LoadState<List<ReadPosition>>> =
        readPositionStates.getOrPut(conversationId) {
            MutableStateFlow(LoadState.Content(ChatStates.readPositions[conversationId].orEmpty(), LOADED_AT))
        }

    override val conversations: Flow<LoadState<List<Conversation>>> = conversationsState
    override val members: Flow<LoadState<List<Member>>> = membersState
    override val viewerId: Flow<String?> = viewerIdState
    override val unreadCount: Flow<Int> = unreadCountState

    override fun conversation(conversationId: String): Flow<LoadState<Conversation>> = conversationState(conversationId)

    override fun messages(
        conversationId: String,
        pages: () -> Int,
    ): Flow<LoadState<ConversationMessages>> {
        pagesOf[conversationId] = pages
        pagesAsked[conversationId] = pages()
        return messagesState(conversationId)
    }

    override fun pins(conversationId: String): Flow<LoadState<List<Pin>>> = pinsState(conversationId)

    override fun readPositions(conversationId: String): Flow<LoadState<List<ReadPosition>>> = readPositionsState(conversationId)

    /** The members the server knows, which a reload of the members ([reloadMembersFor]) shows. */
    var serverMembers: List<Member> = members

    private val memberReloads =
        MemberReloads {
            calls += "reloadMembers"
            membersState.value = LoadState.Content(serverMembers, LOADED_AT)
        }

    override suspend fun reloadMembersFor(memberIds: Set<String>) = memberReloads.reloadFor(memberIds)

    override suspend fun refreshConversations() {
        calls += "refreshConversations"
    }

    /** Reads the conversation again: what it holds now, loaded at [now]. */
    override suspend fun refreshConversation(conversationId: String) {
        calls += "refreshConversation $conversationId"
        conversationState(conversationId).update { state -> if (state is LoadState.Content) state.copy(loadedAt = now) else state }
    }

    /** What reading the messages again brings, such as an older page. */
    var onRefreshMessages: (conversationId: String) -> Unit = {}

    override suspend fun refreshMessages(conversationId: String) {
        calls += "refreshMessages $conversationId"
        pagesOf[conversationId]?.let { pagesAsked[conversationId] = it() }
        onRefreshMessages(conversationId)
    }

    override suspend fun refreshPins(conversationId: String) {
        calls += "refreshPins $conversationId"
    }

    override suspend fun refreshMembers() {
        calls += "refreshMembers"
    }

    /** How many messages a search finds a page at a time. */
    var searchPageSize: Int = 50

    /** How many files one page holds. */
    var filesPageSize: Int = 50

    /** The loaded messages holding [query], [searchPageSize] at a time: a cursor is how many came before. */
    override suspend fun searchMessages(
        query: String,
        conversationId: String?,
        cursor: String?,
    ): FoundMessages {
        change("searchMessages $query ${conversationId ?: "everywhere"}")
        val found =
            loadedMessages(conversationId)
                .filter { !it.deleted && it.text.contains(query, ignoreCase = true) }
                .sortedByDescending { it.createdAt }
        val start = cursor?.toInt() ?: 0
        val end = (start + searchPageSize).coerceAtMost(found.size)
        return FoundMessages(found.subList(start, end), total = found.size, nextCursor = end.toString().takeIf { end < found.size })
    }

    /** The files of the loaded messages that match, [filesPageSize] at a time: a cursor is how many came before. */
    override suspend fun files(
        conversationId: String,
        group: ConversationFileGroup?,
        query: String?,
        cursor: String?,
    ): ConversationFiles {
        change("files $conversationId ${group ?: "all"} ${query.orEmpty()}".trim())
        val found =
            loadedMessages(conversationId)
                .filterNot { it.deleted }
                .sortedByDescending { it.createdAt }
                .flatMap { message -> message.files.map { ConversationFile(it, message.id, message.authorId, message.createdAt) } }
                .filter { group == null || groupOf(it.file.kind) == group }
                .filter { query == null || it.file.name.contains(query, ignoreCase = true) }
        val start = cursor?.toInt() ?: 0
        val end = (start + filesPageSize).coerceAtMost(found.size)
        return ConversationFiles(found.subList(start, end), total = found.size, nextCursor = end.toString().takeIf { end < found.size })
    }

    private fun loadedMessages(conversationId: String?): List<Message> =
        (conversationId?.let(::listOf) ?: listed().map { it.id })
            .flatMap { (messagesState(it).value as? LoadState.Content)?.data?.messages.orEmpty() }

    private fun groupOf(kind: MessageFileKind): ConversationFileGroup =
        when (kind) {
            MessageFileKind.Image, MessageFileKind.Video -> ConversationFileGroup.PhotosAndVideos
            MessageFileKind.Audio, MessageFileKind.File -> ConversationFileGroup.OtherFiles
        }

    override suspend fun createRoom(name: String): Conversation {
        change("createRoom $name")
        return made(ChatStates.conversation("c-made-${++made}", ConversationKind.FamilyRoom, name = name, can = ChatStates.familyRoomMaker))
    }

    override suspend fun createPrivateRoom(
        name: String,
        memberIds: List<String>,
    ): Conversation {
        change("createPrivateRoom $name ${memberIds.joinToString(",")}")
        val members = listOfNotNull(viewerIdState.value) + memberIds
        val room =
            ChatStates.conversation(
                "c-made-${++made}",
                ConversationKind.PrivateRoom,
                name = name,
                memberIds = members,
                can = ChatStates.all,
            )
        return made(room)
    }

    override suspend fun openDirectMessage(memberId: String): Conversation {
        change("openDirectMessage $memberId")
        listed().firstOrNull { it.kind == ConversationKind.Direct && memberId in it.memberIds }?.let { return it }
        return made(ChatStates.directMessage("c-made-${++made}", memberId))
    }

    override suspend fun renameConversation(
        conversationId: String,
        name: String,
    ) {
        change("renameConversation $conversationId $name")
        updateConversation(conversationId) { it.copy(name = name) }
    }

    override suspend fun deleteConversation(conversationId: String) {
        change("deleteConversation $conversationId")
        setListed(listed().filterNot { it.id == conversationId })
    }

    override suspend fun addMembers(
        conversationId: String,
        memberIds: List<String>,
    ) {
        change("addMembers $conversationId ${memberIds.joinToString(",")}")
        updateConversation(conversationId) { it.copy(memberIds = it.memberIds + memberIds) }
    }

    override suspend fun leaveConversation(conversationId: String) {
        change("leaveConversation $conversationId")
        setListed(listed().filterNot { it.id == conversationId })
    }

    override suspend fun postMessage(
        conversationId: String,
        text: String,
        replyToId: String?,
        fileIds: List<String>,
        link: StoredLink?,
    ): Message {
        val files = if (fileIds.isEmpty()) "" else " files=${fileIds.joinToString(",")}"
        val linked = link?.let { " link=${it.module}/${it.itemId}" }.orEmpty()
        change("postMessage $conversationId $text${replyToId?.let { " reply=$it" }.orEmpty()}$files$linked")
        val author = viewerIdState.value.orEmpty()
        val replyTo =
            replyToId?.let { id ->
                loadedMessages(conversationId).firstOrNull { it.id == id }?.let { quoted ->
                    ReplyQuote(
                        quoted.id,
                        quoted.authorId,
                        quoted.text,
                        quoted.files.size,
                        quoted.files.firstOrNull()?.name,
                        quoted.link,
                        quoted.deleted,
                    )
                }
            }
        val message =
            ChatStates.message(
                "m-posted-${++made}",
                author,
                text,
                now.toString(),
                conversationId = conversationId,
                replyTo = replyTo,
                viewerId = author,
            )
        updateMessages(conversationId) { it + message }
        updateConversation(conversationId) {
            it.copy(lastMessageAt = now, lastMessage = LastMessage(message.id, author, text, 0, null, now))
        }
        return message
    }

    override suspend fun postPoll(
        conversationId: String,
        poll: NewPoll,
    ): Message {
        val options = poll.options.mapIndexed { index, choice -> PollOption("o-${index + 1}", choice, emptyList()) }
        change("postPoll $conversationId $poll")
        val author = viewerIdState.value.orEmpty()
        val message =
            ChatStates
                .message("m-posted-${++made}", author, poll.question, now.toString(), conversationId = conversationId, viewerId = author)
                .copy(poll = Poll(poll.kind, poll.several, options, closed = false, can = PollCan(vote = true, close = true)))
        updateMessages(conversationId) { it + message }
        return message
    }

    /** Runs before a vote is answered, such as to hold it back. */
    var onVote: suspend () -> Unit = {}

    override suspend fun voteInPoll(
        conversationId: String,
        messageId: String,
        optionIds: Set<String>,
    ) {
        calls += "voteInPoll $messageId ${optionIds.joinToString(",")}".trim()
        onVote()
        failure?.let { throw it }
        updateMessage(conversationId, messageId) { it.copy(poll = it.poll?.withVote(viewerIdState.value.orEmpty(), optionIds)) }
    }

    override suspend fun closePoll(
        conversationId: String,
        messageId: String,
    ) {
        change("closePoll $messageId")
        updateMessage(conversationId, messageId) {
            it.copy(poll = it.poll?.copy(closed = true, can = PollCan(vote = false, close = false)))
        }
    }

    override suspend fun editMessage(
        conversationId: String,
        messageId: String,
        text: String,
    ) {
        change("editMessage $conversationId $messageId $text")
        updateMessage(conversationId, messageId) { it.copy(text = text, editedAt = now) }
    }

    override suspend fun deleteMessage(
        conversationId: String,
        messageId: String,
    ) {
        change("deleteMessage $conversationId $messageId")
        updateMessage(conversationId, messageId) { it.copy(text = "", files = emptyList(), deletedAt = now) }
    }

    override suspend fun setReaction(
        conversationId: String,
        messageId: String,
        emoji: String,
        given: Boolean,
    ) {
        change("setReaction $conversationId $messageId $emoji $given")
        val viewer = viewerIdState.value.orEmpty()
        updateMessage(conversationId, messageId) { message ->
            val others =
                message.reactions
                    .firstOrNull { it.emoji == emoji }
                    ?.memberIds
                    .orEmpty()
                    .minus(viewer)
            val givers = if (given) others + viewer else others
            val kept = message.reactions.filterNot { it.emoji == emoji }
            message.copy(reactions = if (givers.isEmpty()) kept else kept + Reaction(emoji, givers))
        }
    }

    override suspend fun setPinned(
        conversationId: String,
        messageId: String,
        pinned: Boolean,
    ) {
        change("setPinned $conversationId $messageId $pinned")
        val viewer = viewerIdState.value.orEmpty()
        updateMessage(conversationId, messageId) { it.copy(pinned = if (pinned) PinMark(viewer, now) else null) }
        val message = loadedMessages(conversationId).firstOrNull { it.id == messageId } ?: return
        pinsState(conversationId).update { state ->
            val pins = (state as? LoadState.Content)?.data.orEmpty().filterNot { it.message.id == messageId }
            LoadState.Content(if (pinned) listOf(Pin(message, viewer, now)) + pins else pins, LOADED_AT)
        }
    }

    override suspend fun sendTyping(conversationId: String) {
        calls += "sendTyping $conversationId"
    }

    override suspend fun markRead(
        conversationId: String,
        messageId: String,
    ): MarkedRead {
        change("markRead $conversationId $messageId")
        updateConversation(conversationId) { it.copy(unreadCount = 0, lastReadMessageId = messageId, firstUnreadMessageId = null) }
        unreadCountState.value = listed().sumOf { it.unreadCount }
        return MarkedRead(lastReadMessageId = messageId, unreadCount = 0)
    }

    private fun change(call: String) {
        calls += call
        failure?.let { throw it }
    }

    private fun listed(): List<Conversation> = (conversationsState.value as? LoadState.Content)?.data.orEmpty()

    private fun setListed(conversations: List<Conversation>) {
        conversationsState.value = LoadState.Content(conversations, LOADED_AT)
    }

    private fun made(conversation: Conversation): Conversation {
        setListed(listed() + conversation)
        conversationState(conversation.id).value = LoadState.Content(conversation, LOADED_AT)
        return conversation
    }

    private fun updateConversation(
        conversationId: String,
        change: (Conversation) -> Conversation,
    ) {
        setListed(listed().map { if (it.id == conversationId) change(it) else it })
        conversationState(conversationId).update { state ->
            if (state is LoadState.Content) state.copy(data = change(state.data)) else state
        }
    }

    private fun updateMessages(
        conversationId: String,
        change: (List<Message>) -> List<Message>,
    ) {
        messagesState(conversationId).update { state ->
            if (state is LoadState.Content) state.copy(data = state.data.copy(messages = change(state.data.messages))) else state
        }
    }

    private fun updateMessage(
        conversationId: String,
        messageId: String,
        change: (Message) -> Message,
    ) = updateMessages(conversationId) { messages -> messages.map { if (it.id == messageId) change(it) else it } }
}
