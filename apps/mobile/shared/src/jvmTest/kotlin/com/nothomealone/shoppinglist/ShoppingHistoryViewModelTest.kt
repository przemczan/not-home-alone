package com.nothomealone.shoppinglist

import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shoppinglist.ui.ShoppingHistoryViewModel
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
class ShoppingHistoryViewModelTest {
    private val repository = FakeShoppingRepository()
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
        val model = ShoppingHistoryViewModel(repository, OfflineState(JvmNetworkMonitor()))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun theStarStarsANameOrUnstarsItsFavourite() =
        runTest {
            val model = model()

            model.onToggleFavourite(bread)
            model.onToggleFavourite(coffee)

            assertEquals(listOf("starFavourite Bread", "unstarFavourite f2"), repository.calls)
        }

    @Test
    fun removingAnEntryAsksFirst() =
        runTest {
            val model = model()

            model.onRemove(milk)
            assertEquals(milk, model.uiState.value.removing)
            model.onRemoveDismissed()
            assertNull(model.uiState.value.removing)

            model.onRemove(milk)
            model.onRemoveConfirmed()

            assertNull(model.uiState.value.removing)
            assertEquals(listOf("removeHistoryEntry h1"), repository.calls)
        }
}
