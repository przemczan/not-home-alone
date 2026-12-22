package com.nothomealone.shoppinglist

import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_list_screen_added
import com.nothomealone.shoppinglist.ui.NoticeText
import com.nothomealone.shoppinglist.ui.ShoppingHistoryUiState
import com.nothomealone.shoppinglist.ui.ShoppingHistoryViewModel
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.shoppinglist.ui.newItemOf
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.days

@OptIn(ExperimentalCoroutinesApi::class)
class ShoppingHistoryViewModelTest {
    private val repository = FakeShoppingRepository()
    private val network = JvmNetworkMonitor()
    private val milk = ShoppingStates.suggestions[0]
    private val coffee = ShoppingStates.suggestions[1]
    private val bread = ShoppingStates.suggestions[2]

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): ShoppingHistoryViewModel {
        val dispatcher = UnconfinedTestDispatcher(testScheduler)
        val model = ShoppingHistoryViewModel(repository, OfflineState(network), AppScope(dispatcher))
        backgroundScope.launch(dispatcher) { model.uiState.collect {} }
        return model
    }

    private suspend fun ShoppingHistoryViewModel.done(): ShoppingNotice.Done = assertIs<ShoppingNotice.Done>(notices.first())

    @Test
    fun theFavouritesAreApartFromWhatWasBoughtLately() {
        val apples = bread.copy(name = "Apples", lastBoughtAt = bread.lastBoughtAt!! + 1.days)
        val state = ShoppingHistoryUiState(suggestions = LoadState.Content(listOf(milk, bread, coffee, apples), LOADED_AT))

        assertEquals(listOf("Milk", "Coffee"), state.favourites.map { it.name })
        assertEquals(listOf("Apples", "Bread"), state.boughtLately.map { it.name })
    }

    @Test
    fun aNameIsAddedAsItWasLastBoughtAndUndoDeletesIt() =
        runTest {
            val model = model()
            val list = ShoppingStates.lists[1]

            model.onAdd(milk, list)
            val notice = model.done()
            assertEquals(NoticeText.Words(Res.string.shopping_list_list_screen_added, "Milk", "Weekly shop"), notice.text)
            notice.onUndo!!()

            assertEquals(listOf("addItem l2 ${newItemOf(milk)}", "deleteItem l2 new-item"), repository.calls)
        }

    @Test
    fun offlineANameIsStillAddedButWithoutUndo() =
        runTest {
            val model = model()
            network.network.value = null

            model.onAdd(milk, ShoppingStates.lists[1])

            assertNull(model.done().onUndo)
            assertEquals(1, repository.calls.size)
        }

    @Test
    fun onlyCurrentListsTheMemberMayChangeCanBeAddedTo() =
        runTest {
            val model = model()
            assertEquals(
                listOf("l2", "l4", "l1", "l3"),
                model.uiState.value.addingTo
                    ?.map { it.id },
            )

            repository.permissionsState.value = ShoppingStates.viewer
            assertEquals(emptyList(), model.uiState.value.addingTo)
        }

    @Test
    fun starringAndUnstarringAreUndone() =
        runTest {
            val model = model()

            model.onToggleFavourite(bread)
            model.done().onUndo!!()
            model.onToggleFavourite(coffee)
            model.done().onUndo!!()

            assertEquals(
                listOf("starFavourite Bread", "unstarFavourite new-favourite", "unstarFavourite f2", "starFavourite Coffee"),
                repository.calls,
            )
        }

    @Test
    fun aRemovedEntryIsHiddenAtOnceAndSentOnLeaving() =
        runTest {
            val model = model()

            model.onRemove(bread)
            assertEquals(
                listOf("Milk", "Coffee"),
                model.uiState.value.all
                    .map { it.name },
            )
            assertTrue(repository.calls.isEmpty())

            model.onLeave()
            assertEquals(listOf("removeHistoryEntry h2"), repository.calls)
        }

    @Test
    fun aRemovedFavouriteStaysWithoutItsHistoryAndUndoBringsItBack() =
        runTest {
            val model = model()

            model.onRemove(milk)
            val shown =
                model.uiState.value.all
                    .first()
            assertEquals("Milk" to 0, shown.name to shown.timesBought)

            model.done().onUndo!!()
            model.onLeave()
            assertEquals(
                milk,
                model.uiState.value.all
                    .first(),
            )
            assertTrue(repository.calls.isEmpty())
        }
}
