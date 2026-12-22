package com.nothomealone.shoppinglist

import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.ui.CategoryOrderViewModel
import com.nothomealone.shoppinglist.ui.NoticeText
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CompletableDeferred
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
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class CategoryOrderViewModelTest {
    private val repository = FakeShoppingRepository()
    private val network = JvmNetworkMonitor()
    private val saved = Category.entries.toList()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): CategoryOrderViewModel {
        val model = CategoryOrderViewModel(repository, OfflineState(network))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun CategoryOrderViewModel.shown() = (uiState.value.order as LoadState.Content).data

    @Test
    fun aDraggedOrderIsSavedAndShown() =
        runTest {
            val model = model()
            val dragged = listOf(Category.Bakery) + saved.filterNot { it == Category.Bakery }

            model.onReorder(dragged, moved = Category.Bakery)

            assertEquals(listOf("setCategoryOrder ${dragged.joinToString(",") { it.key }}"), repository.calls)
            assertEquals(dragged, model.shown())
        }

    @Test
    fun aMoveSaysTheNewPlaceAndUndoPutsItBack() =
        runTest {
            val model = model()

            model.onMove(Category.Bakery, -3)
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            assertEquals(NoticeText.Moved(Category.Bakery, position = 1), notice.text)
            assertEquals(Category.Bakery, model.shown().first())

            notice.onUndo!!()
            assertEquals(saved, model.shown())
        }

    @Test
    fun movingSavesTheOrderAndOutsideTheListNothing() =
        runTest {
            val model = model()

            model.onMove(Category.Dairy, -1)
            assertEquals(listOf(Category.Dairy, Category.Produce), model.shown().take(2))

            model.onMove(Category.Dairy, -1)
            model.onMove(Category.Other, 1)
            assertEquals(1, repository.calls.size)
        }

    @Test
    fun theNewOrderShowsWhileSavingAndGoesBackWhenItFails() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            val failing =
                object : ShoppingRepository by repository {
                    override suspend fun setCategoryOrder(categories: List<Category>) {
                        gate.await()
                        throw NeedsConnectionException()
                    }
                }
            val gated = CategoryOrderViewModel(failing, OfflineState(network))
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { gated.uiState.collect {} }

            gated.onMove(Category.Dairy, -1)
            assertEquals(Category.Dairy, gated.shown().first())

            gate.complete(Unit)
            assertIs<NeedsConnectionException>(assertIs<ShoppingNotice.Failed>(gated.notices.first()).cause)
            assertEquals(saved, gated.shown())
        }

    @Test
    fun aMoveMadeWhileAnotherIsSavedIsSentAfterIt() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            val slow =
                object : ShoppingRepository by repository {
                    override suspend fun setCategoryOrder(categories: List<Category>) {
                        gate.await()
                        repository.setCategoryOrder(categories)
                    }
                }
            val gated = CategoryOrderViewModel(slow, OfflineState(network))
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { gated.uiState.collect {} }

            gated.onMove(Category.Dairy, -1)
            gated.onMove(Category.Bakery, -3)
            val both = gated.shown()
            assertEquals(listOf(Category.Bakery, Category.Dairy), both.take(2))
            gate.complete(Unit)

            assertEquals("setCategoryOrder ${both.joinToString(",") { it.key }}", repository.calls.last())
            assertEquals(both, gated.shown())
        }

    @Test
    fun nothingIsSavedOfflineOrWithViewOnly() =
        runTest {
            val model = model()

            network.network.value = null
            model.onMove(Category.Dairy, -1)
            network.network.value = "wifi"
            repository.permissionsState.value = ShoppingStates.viewer
            model.onMove(Category.Dairy, -1)

            assertTrue(repository.calls.isEmpty())
            assertEquals(saved, model.shown())
        }
}
