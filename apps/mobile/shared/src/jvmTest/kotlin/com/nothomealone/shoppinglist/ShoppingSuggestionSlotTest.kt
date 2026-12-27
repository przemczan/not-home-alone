package com.nothomealone.shoppinglist

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.justsayit.SuggestedThingHost
import com.nothomealone.modules.Suggestion
import com.nothomealone.notifications.push.devicePreferencesInMemory
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.ui.justsayit.ShoppingSuggestionSlot
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** An item "Just say it" suggests: which list it goes to, and what happens when that list is gone meanwhile. */
@OptIn(ExperimentalTestApi::class)
class ShoppingSuggestionSlotTest {
    private val repository =
        FakeShoppingRepository(
            lists =
                listOf(
                    ShoppingStates.list(id = "l1", name = "Pharmacy"),
                    ShoppingStates.list(id = "l2", name = "Weekly shop", pinned = true),
                ),
        )
    private val preferences = devicePreferencesInMemory()
    private val slot = ShoppingSuggestionSlot(repository, preferences)

    @Test
    fun anItemGoesToTheListUsedLast() =
        runComposeUiTest {
            runBlocking { preferences.setLastJustSayItList("l1") }
            val host = hostOf(Suggestion.ShoppingItem("Flour", 2.0, "kg"))
            waitUntil { host.look?.supporting == "Pharmacy · 2 kg" }

            assertTrue(runBlocking { host.thing.add() })
            assertEquals(listOf("addItemNow l1 ${NewItem("Flour", 2.0, ItemUnit.Kilograms)}"), repository.calls)
        }

    @Test
    fun aListArchivedMeanwhileAsksForAnother() =
        runComposeUiTest {
            val host = hostOf(Suggestion.ShoppingItem("Milk", null, null))
            waitUntil { host.look?.supporting == "Weekly shop" }
            repository.failure = ApiProblemException(ApiProblem("/problems/list-archived", "Archived", 409), Headers.Empty)

            assertFalse(runBlocking { host.thing.add() })
            waitUntil { host.look?.choice != null }
            assertEquals("Weekly shop was archived a moment ago. Choose another list.", host.look?.failure)

            host.open = SuggestedThingHost.Panel.Choose
            waitFor(hasText("Pharmacy"))
            onNodeWithText("Weekly shop").assertDoesNotExist()
            onNodeWithText("Keep the changes").performClick()
            waitUntil { host.look?.choice == null }
            assertNull(assertNotNull(host.look).failure)

            repository.failure = null
            assertTrue(runBlocking { host.thing.add() })
            assertEquals(listOf("addItemNow l1 ${NewItem("Milk")}"), repository.calls)
        }

    private fun ComposeUiTest.hostOf(suggestion: Suggestion): SuggestedThingHost {
        val host = SuggestedThingHost(assertNotNull(slot.suggestedOf(suggestion)))
        setContent { host.Content() }
        return host
    }
}
