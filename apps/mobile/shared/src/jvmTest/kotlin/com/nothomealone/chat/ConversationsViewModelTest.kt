package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.chatFailureText
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_dialog_failed
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.states.OfflineState
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class ConversationsViewModelTest {
    private val repository = FakeChatRepository()
    private val mayStart = MutableStateFlow(true)
    private val clock =
        object : Clock {
            override fun now(): Instant = ChatStates.NOW
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): ConversationsViewModel {
        val model =
            ConversationsViewModel(
                repository = repository,
                clock = clock,
                appScope = AppScope(Dispatchers.Main),
                offlineState = OfflineState(JvmNetworkMonitor(), clock),
                mayStart = mayStart,
            )
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private val conversation get() = ChatStates.conversations.associateBy { it.id }

    @Test
    fun theStateCarriesTheConversationsMembersViewerAndWhetherTheyMayStart() =
        runTest {
            val model = model()
            val state = model.uiState.value

            assertEquals(ChatStates.conversations, (state.conversations as LoadState.Content).data)
            assertEquals(ChatStates.members, state.members)
            assertEquals(ChatStates.ANNA, state.viewerId)
            assertTrue(state.mayStart)
            assertEquals(ChatStates.NOW, model.now())

            mayStart.value = false
            repository.membersState.value = LoadState.Error(IOException())
            assertFalse(model.uiState.value.mayStart)
            assertEquals(emptyList(), model.uiState.value.members)
        }

    @Test
    fun aRoomIsMadeTrimmedAndOpens() =
        runTest {
            val model = model()

            model.onCreateRoom("  Holidays ")

            assertEquals(listOf("createRoom Holidays"), repository.calls)
            assertEquals("c-made-1", model.opened.first())
        }

    @Test
    fun aPrivateRoomIsMadeWithItsMembersAndOpens() =
        runTest {
            val model = model()

            model.onCreatePrivateRoom(" Surprise", listOf(TOMEK, OLA))

            assertEquals(listOf("createPrivateRoom Surprise $TOMEK,$OLA"), repository.calls)
            assertEquals("c-made-1", model.opened.first())
        }

    @Test
    fun aDirectMessageOpensTheOneThereIsOrANewOne() =
        runTest {
            val model = model()

            model.onOpenDirectMessage(TOMEK)
            assertEquals(ChatStates.DM_TOMEK, model.opened.first())

            repository.conversationsState.value = LoadState.Content(emptyList(), LOADED_AT)
            model.onOpenDirectMessage(JAN)
            assertEquals("c-made-1", model.opened.first())
            assertEquals(listOf("openDirectMessage $TOMEK", "openDirectMessage $JAN"), repository.calls)
        }

    @Test
    fun renamingSendsTheTrimmedNameAndTheSameNameNothing() =
        runTest {
            val model = model()
            val parents = conversation.getValue(ChatStates.PARENTS)

            model.changes.onRename(parents, " Parents ")
            model.changes.onRename(parents, "   ")
            model.changes.onRename(parents, "Mum and dad ")

            assertEquals(listOf("renameConversation ${ChatStates.PARENTS} Mum and dad"), repository.calls)
        }

    @Test
    fun addingLeavingAndDeletingGoToTheServer() =
        runTest {
            val model = model()
            val parents = conversation.getValue(ChatStates.PARENTS)

            model.changes.onAddMembers(parents, emptyList())
            model.changes.onAddMembers(parents, listOf(OLA))
            model.changes.onLeave(parents)
            model.changes.onDelete(conversation.getValue(ChatStates.BIRTHDAY))

            assertEquals(
                listOf(
                    "addMembers ${ChatStates.PARENTS} $OLA",
                    "leaveConversation ${ChatStates.PARENTS}",
                    "deleteConversation ${ChatStates.BIRTHDAY}",
                ),
                repository.calls,
            )
        }

    @Test
    fun aFailedChangeIsANoticeAndOpensNothing() =
        runTest {
            val model = model()
            val refused = ApiProblemException(ApiProblem(type = "/problems/forbidden", title = "Forbidden", status = 403), Headers.Empty)
            repository.failure = refused

            model.onCreateRoom("Holidays")

            val notice = assertIs<ChatNotice.Failed>(model.notices.first())
            assertEquals(refused, notice.cause)
            assertEquals(Res.string.chat_dialog_failed, chatFailureText(refused))
            assertEquals(Res.string.common_server_unreachable, chatFailureText(IOException()))
        }

    @Test
    fun refreshingLoadsTheListAgain() =
        runTest {
            model().refresh()

            assertEquals(listOf("refreshConversations"), repository.calls)
        }
}
