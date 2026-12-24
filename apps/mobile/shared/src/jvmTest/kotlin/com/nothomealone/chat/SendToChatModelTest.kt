package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.DM_JAN
import com.nothomealone.chat.ChatStates.DM_TOMEK
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.ui.sendtochat.SendToChatBlock
import com.nothomealone.chat.ui.sendtochat.SendToChatModel
import com.nothomealone.chat.ui.sendtochat.SendToChatRefusal
import com.nothomealone.chat.ui.sendtochat.blockOf
import com.nothomealone.chat.ui.sendtochat.refusalOf
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import io.ktor.http.Headers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** "Send to chat" (docs/chat/spec.md › Send to chat): what it lists, what it posts and how it says no. */
@OptIn(ExperimentalCoroutinesApi::class)
class SendToChatModelTest {
    private val repository = FakeChatRepository()
    private val chatAccess = MutableStateFlow<ModuleAccess?>(ModuleAccess.Open(ModulePermission.Edit))
    private val online = MutableStateFlow(true)
    private val lastUsedChat = LastUsedChat()
    private val link = StoredLink(ModuleKeys.NOTES, "n1")

    private fun TestScope.model(): SendToChatModel =
        SendToChatModel(repository, link, chatAccess, online, lastUsedChat, backgroundScope + UnconfinedTestDispatcher(testScheduler))

    private fun TestScope.sent(model: SendToChatModel): List<Conversation> {
        val sent = mutableListOf<Conversation>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.sent.collect { sent += it } }
        return sent
    }

    @Test
    fun theChatUsedLastIsListedFirstAndChosen() =
        runTest {
            lastUsedChat.onUsed(DM_TOMEK)

            val state = model().uiState.value

            assertEquals(listOf(DM_TOMEK) + (ChatStates.listOrder - DM_TOMEK), state.chats.loaded?.map { it.id })
            assertEquals(DM_TOMEK, state.chosen?.id)
            assertTrue(state.canSend)
        }

    @Test
    fun withNoneUsedYetTheOneWithTheLatestMessageStaysChosenWhateverComesMeanwhile() =
        runTest {
            val model = model()
            val first =
                model.uiState.value.chosen
                    ?.id
            assertEquals(ChatStates.conversations.maxBy { it.lastMessageAt!! }.id, first)

            val later = ChatStates.conversations.map { if (it.id == DM_JAN) it.copy(lastMessageAt = ChatStates.NOW) else it }
            repository.conversationsState.value = LoadState.Content(later, LOADED_AT)

            assertEquals(
                first,
                model.uiState.value.chosen
                    ?.id,
            )
        }

    @Test
    fun aPickedChatThatClosesLeavesNoneChosen() =
        runTest {
            val model = model()
            model.onPick(DM_TOMEK)

            repository.conversationsState.value =
                LoadState.Content(ChatStates.conversations.map { if (it.id == DM_TOMEK) it.copy(closed = true) else it }, LOADED_AT)

            assertFalse(model.uiState.value.canSend)
        }

    @Test
    fun sendPostsTheLinkWithTheTrimmedTextInThePickedConversation() =
        runTest {
            val model = model()
            val sent = sent(model)

            model.onPick(DM_TOMEK)
            model.onSend("  For Saturday  ")

            assertEquals(listOf("postMessage $DM_TOMEK For Saturday link=notes/n1"), repository.calls)
            assertEquals(listOf(DM_TOMEK), sent.map { it.id })
            assertEquals(DM_TOMEK, lastUsedChat.conversationId)
            assertFalse(model.uiState.value.sending)
        }

    @Test
    fun anEmptyMessageSendsTheLinkAlone() =
        runTest {
            lastUsedChat.onUsed(GENERAL)
            val model = model()

            model.onSend("   ")

            assertEquals(listOf("postMessage $GENERAL  link=notes/n1"), repository.calls)
        }

    @Test
    fun aRefusalPostsNothingSaysWhyAndGoesOnceAnotherConversationIsPicked() =
        runTest {
            repository.failure = problem("/problems/conversation-closed", 409)
            val model = model()
            val sent = sent(model)

            model.onPick(DM_TOMEK)
            model.onSend("Hi")

            assertEquals(SendToChatRefusal.Closed, model.uiState.value.refusal)
            assertEquals(emptyList(), sent)
            assertTrue(model.uiState.value.canSend)

            model.onPick(GENERAL)

            assertNull(model.uiState.value.refusal)
        }

    @Test
    fun eachRefusalIsToldApart() {
        assertEquals(
            SendToChatRefusal.LinkNotAvailable,
            refusalOf(problem("/problems/validation-failed", 422, listOf("link-not-available"))),
        )
        assertEquals(SendToChatRefusal.Closed, refusalOf(problem("/problems/conversation-closed", 409)))
        assertEquals(SendToChatRefusal.SwitchedOff, refusalOf(problem("/problems/module-switched-off", 403)))
        assertEquals(SendToChatRefusal.CantPost, refusalOf(problem("/problems/module-permission-too-low", 403)))
        assertIs<SendToChatRefusal.Failed>(refusalOf(problem("/problems/validation-failed", 422, listOf("text-too-long"))))
        assertIs<SendToChatRefusal.Failed>(refusalOf(IOException("offline")))
    }

    @Test
    fun chatSwitchedOffOrThePermissionDroppingWhileOpenBlocksSend() =
        runTest {
            val model = model()

            chatAccess.value = ModuleAccess.SwitchedOff
            assertEquals(SendToChatBlock.SwitchedOff, model.uiState.value.blocked)
            assertFalse(model.uiState.value.canSend)

            chatAccess.value = ModuleAccess.Open(ModulePermission.View)
            assertEquals(SendToChatBlock.CantPost, model.uiState.value.blocked)

            model.onSend("Hi")
            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun chatsAccessBlocksOnlyBelowEdit() {
        assertNull(blockOf(null))
        assertNull(blockOf(ModuleAccess.Open(ModulePermission.Edit)))
        assertEquals(SendToChatBlock.CantPost, blockOf(ModuleAccess.Open(ModulePermission.View)))
        assertEquals(SendToChatBlock.CantPost, blockOf(ModuleAccess.NotAvailable))
        assertEquals(SendToChatBlock.SwitchedOff, blockOf(ModuleAccess.SwitchedOff))
    }

    @Test
    fun offlineSendIsOff() =
        runTest {
            online.value = false
            val model = model()

            model.onSend("Hi")

            assertFalse(model.uiState.value.canSend)
            assertEquals(emptyList(), repository.calls)
        }

    private fun problem(
        type: String,
        status: Int,
        reasons: List<String> = emptyList(),
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = status, reasons = reasons), Headers.Empty)
}
