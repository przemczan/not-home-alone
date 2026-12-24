package com.nothomealone.chat

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.ui.search.MessageSearchScreen
import com.nothomealone.chat.ui.search.MessageSearchViewModel
import com.nothomealone.chat.ui.search.NextPage
import com.nothomealone.chat.ui.search.PagedSearchState
import com.nothomealone.chat.ui.search.excerptOf
import com.nothomealone.chat.ui.search.messageSearch
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/** Searching messages: [messageSearch] over a fake repository, and the screen up to the jump to a message. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class MessageSearchTest {
    private val repository = FakeChatRepository()

    private val clock =
        object : Clock {
            override fun now(): Instant = ChatStates.NOW
        }

    private fun storeGarageMessages(count: Int) {
        val messages =
            List(count) { ChatStates.message("m$it", TOMEK, "Garage $it", (ChatStates.NOW - (count - it).minutes).toString()) }
        repository.messagesState(GENERAL).value = LoadState.Content(ConversationMessages(messages, hasOlder = false), LOADED_AT)
    }

    @Test
    fun typingAsksTheServerOnceItPauses() =
        runTest {
            val search = messageSearch(repository, backgroundScope)

            listOf("p", "pi", "pick", "pick ").forEach(search::onQuery)
            assertEquals(PagedSearchState.Searching("pick"), search.state.value)
            testScheduler.advanceTimeBy(1_000)

            assertEquals(listOf("searchMessages pick everywhere"), repository.calls)
            assertEquals(listOf("g1"), assertIs<PagedSearchState.Found<Message>>(search.state.value).items.map { it.id })

            search.onQuery("")
            assertEquals(PagedSearchState.NothingTyped, search.state.value)
        }

    @Test
    fun aFailedPageKeepsWhatWasFoundAndCanBeAskedForAgain() =
        runTest {
            storeGarageMessages(3)
            repository.searchPageSize = 2
            val search = messageSearch(repository, this, conversationId = GENERAL)

            repository.failure = IOException()
            search.onQuery("garage")
            advanceUntilIdle()
            assertEquals("garage", assertIs<PagedSearchState.Failed>(search.state.value).query)

            repository.failure = null
            search.retry()
            advanceUntilIdle()
            repository.failure = IOException()
            search.loadMore()
            advanceUntilIdle()
            val failed = assertIs<PagedSearchState.Found<Message>>(search.state.value)
            assertEquals(listOf("m2", "m1"), failed.items.map { it.id })
            assertEquals(3, failed.total)
            assertIs<NextPage.Failed>(failed.nextPage)

            repository.failure = null
            search.loadMore()
            advanceUntilIdle()
            val whole = assertIs<PagedSearchState.Found<Message>>(search.state.value)
            assertEquals(listOf("m2", "m1", "m0"), whole.items.map { it.id })
            assertEquals(NextPage.None, whole.nextPage)
        }

    @Test
    fun whatIsNewJoinsThePagesFoundWithoutLosingAny() =
        runTest {
            storeGarageMessages(5)
            repository.searchPageSize = 2
            val search = messageSearch(repository, this, conversationId = GENERAL)
            search.onQuery("garage")
            advanceUntilIdle()
            search.loadMore()
            advanceUntilIdle()

            storeGarageMessages(6)
            search.refresh()
            advanceUntilIdle()

            val found = assertIs<PagedSearchState.Found<Message>>(search.state.value)
            assertEquals(listOf("m5", "m4", "m3", "m2", "m1"), found.items.map { it.id })
            assertEquals(6, found.total)
            assertIs<NextPage.Waiting>(found.nextPage)
        }

    @Test
    fun aMessageFoundOpensInItsChat() =
        runComposeUiTest {
            storeGarageMessages(30)
            repository.searchPageSize = 1
            val jumps = MessageJumps()
            val navigator = FakeShellNavigator()
            val model = MessageSearchViewModel(repository, jumps, OfflineState(JvmNetworkMonitor(), clock), clock)
            setContent { NhaTheme { MessageSearchScreen("garage", navigator, model) } }

            // The next page loads by itself as the end of the first is in view.
            val second = hasText("Garage 28") and hasText("Tomek · General") and hasRole(Role.Button)
            waitFor(second)
            onNode(second).performClick()

            assertEquals(listOf("push ${ConversationRoute(GENERAL)}"), navigator.went)
            assertEquals("m28", runBlocking { jumps.requestedIn(GENERAL).first() })
        }

    @Test
    fun aLongMessageShowsFromShortlyBeforeTheWordFound() {
        val excerpt = excerptOf("Nobody told me, but the old bike is\nin the Łódź garage", "lodz")

        assertEquals("…bike is in the Łódź garage", excerpt.text)
        assertEquals(listOf("Łódź"), excerpt.marks.map { excerpt.text.substring(it) })
    }
}
