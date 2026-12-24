package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.ui.ConversationLinks
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CoroutineScope
import kotlin.time.Clock
import kotlin.time.Instant

/** General, seen by Anna: Jan's mention of her unread, under "New messages". */
object ConversationFixture {
    val general = ChatStates.general().copy(lastReadMessageId = "g5", firstUnreadMessageId = "g6")

    fun uiState(typing: List<String> = listOf(OLA)) =
        ConversationUiState(
            conversation = LoadState.Content(general, LOADED_AT),
            messages = LoadState.Content(ConversationMessages(ChatStates.generalMessages, hasOlder = false), LOADED_AT),
            pins = ChatStates.pins.getValue(GENERAL),
            readPositions = ChatStates.readPositions.getValue(GENERAL),
            members = ChatStates.members,
            viewerId = ChatStates.ANNA,
            typing = typing,
            newMessagesFrom = "g6",
            newMessagesCount = 1,
            anchorFixed = true,
        )

    /** Every screen a chat's options may lead to. */
    internal val links = ConversationLinks(onSearch = {}, onOpenPins = {}, onOpenFiles = {}, onOpenMembers = {})

    /** The view model of [conversationId] over fakes, its background work in [scope]. */
    fun viewModel(
        scope: CoroutineScope,
        repository: FakeChatRepository,
        conversationId: String = GENERAL,
        drafts: ChatDrafts = ChatDrafts(),
        uploadQueue: FakeUploadQueue = FakeUploadQueue(),
        fileTransfers: FakeFileTransfers = FakeFileTransfers(),
        messageJumps: MessageJumps = MessageJumps(),
        attachRequests: AttachRequests = AttachRequests(),
        lastUsedChat: LastUsedChat = LastUsedChat(),
    ) = ConversationViewModel(
        conversationId = conversationId,
        repository = repository,
        drafts = drafts,
        typingStore = TypingStore(scope),
        uploadQueue = uploadQueue,
        fileMessages = FileMessages(repository, uploadQueue, scope),
        fileTransfers = fileTransfers,
        messageJumps = messageJumps,
        attachRequests = attachRequests,
        lastUsedChat = lastUsedChat,
        appScope = AppScope(scope.coroutineContext),
        offlineState = OfflineState(JvmNetworkMonitor(), ChatClock),
        clock = ChatClock,
    )

    /** Always [ChatStates.NOW]. */
    object ChatClock : Clock {
        override fun now(): Instant = ChatStates.NOW
    }
}
