package com.nothomealone.shoppinglist

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.shopping_list_errors_list_archived
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.ui.ShoppingListsViewModel
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.shoppinglist.ui.archivedLists
import com.nothomealone.shoppinglist.ui.currentLists
import com.nothomealone.shoppinglist.ui.failureText
import com.nothomealone.states.OfflineState
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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

@OptIn(ExperimentalCoroutinesApi::class)
class ShoppingListsViewModelTest {
    private val repository = FakeShoppingRepository()
    private val network = JvmNetworkMonitor()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): ShoppingListsViewModel {
        val model = ShoppingListsViewModel(repository, OfflineState(network))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun theCurrentListsShowPinnedFirstAndTheArchivedApart() {
        assertEquals(listOf("l2", "l4", "l1", "l3"), currentLists(ShoppingStates.lists).map { it.id })
        assertEquals(listOf("l5", "l6"), archivedLists(ShoppingStates.lists).map { it.id })
    }

    @Test
    fun changesNeedAConnectionOfflineOrFromThePhonesCopy() =
        runTest {
            val model = model()
            assertFalse(model.uiState.value.needsConnection)
            assertEquals(2, model.uiState.value.archivedCount)

            repository.listsState.value = LoadState.Content(ListsScreenData(ShoppingStates.lists, fromOfflineCopy = true), LOADED_AT)
            assertTrue(model.uiState.value.needsConnection)

            repository.listsState.value = LoadState.Content(ListsScreenData(ShoppingStates.lists, fromOfflineCopy = false), LOADED_AT)
            network.network.value = null
            assertTrue(model.uiState.value.offline)
            assertTrue(model.uiState.value.needsConnection)
        }

    @Test
    fun aNewListIsMadeTrimmedAndOpens() =
        runTest {
            val model = model()

            model.onCreate("  Party ", isPrivate = true)

            assertEquals(listOf("createList Party private=true"), repository.calls)
            assertEquals("new", model.made.first())
        }

    @Test
    fun renamingSendsTheTrimmedNameAndTheSameNameNothing() =
        runTest {
            val model = model()
            val list = ShoppingStates.lists[1]

            model.onRename(list, " Weekly shop ")
            model.onRename(list, "   ")
            model.onRename(list, "Big shop ")

            assertEquals(listOf("renameList l2 Big shop"), repository.calls)
        }

    @Test
    fun pinningSharingAndDeletingGoToTheServer() =
        runTest {
            val model = model()
            val lists = ShoppingStates.lists

            model.onSetPinned(lists[0], pinned = true)
            model.onShare(lists[2])
            model.onDelete(lists[0])

            assertEquals(listOf("setPinned l1 true", "shareList l3", "deleteList l1"), repository.calls)
        }

    @Test
    fun archivingOffersUndoWhichRestores() =
        runTest {
            val model = model()
            val list = ShoppingStates.lists[0]

            model.onArchive(list)
            val notice = assertIs<ShoppingNotice.Archived>(model.notices.first())
            model.onRestore(notice.list)

            assertEquals(listOf("setArchived l1 true", "setArchived l1 false"), repository.calls)
        }

    @Test
    fun aChangeOfflineSaysItNeedsAConnection() =
        runTest {
            val model = model()
            repository.failure = NeedsConnectionException()

            model.onSetPinned(ShoppingStates.lists[0], pinned = true)

            val notice = assertIs<ShoppingNotice.Failed>(model.notices.first())
            assertIs<NeedsConnectionException>(notice.cause)
            assertEquals(Res.string.shopping_list_offline_needs_connection, failureText(notice.cause))
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aRefusalOrNoAnswerSaysWhy() {
        val archived = ApiProblemException(ApiProblem(type = "/problems/list-archived", title = "Archived", status = 409), Headers.Empty)
        assertEquals(Res.string.shopping_list_errors_list_archived, failureText(archived))
        assertEquals(Res.string.common_server_unreachable, failureText(IOException("No route")))
    }
}
