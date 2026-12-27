package com.nothomealone.shoppinglist

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_clear_bought_cleared
import com.nothomealone.resources.shopping_list_list_screen_deleted
import com.nothomealone.resources.shopping_list_select_items_deleted
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.shoppinglist.ui.NoticeText
import com.nothomealone.shoppinglist.ui.ShoppingListViewModel
import com.nothomealone.shoppinglist.ui.ShoppingNotice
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
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class ShoppingListViewModelTest {
    private val repository = FakeShoppingRepository()
    private val network = JvmNetworkMonitor()
    private val directory = Files.createTempDirectory("shopping-list-view-model-test")
    private val bought = setOf("i8", "i9", "i10")

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.model(): ShoppingListViewModel {
        val dispatcher = UnconfinedTestDispatcher(testScheduler)
        val preferences =
            DevicePreferences(
                PreferenceDataStoreFactory.createWithPath(scope = backgroundScope) {
                    directory.resolve("device_preferences.preferences_pb").toOkioPath()
                },
            )
        val model =
            ShoppingListViewModel("l2", repository, FakeMembersRepository(), OfflineState(network), preferences, AppScope(dispatcher))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(dispatcher) { model.uiState.collect {} }
        // The phone's preferences are read from their file first.
        model.uiState.first { it.data != null }
        return model
    }

    private fun ShoppingListViewModel.shownBought(): Set<String> =
        uiState.value
            .groups(uiState.value.data!!)
            .bought
            .map { it.item.id }
            .toSet()

    @Test
    fun clearingSendsTheItemsAskedAboutAndSaysHowMany() =
        runTest {
            val model = model()

            model.onClearBought(setOf("i8", "i9"))

            // Not Apples, bought since the question opened.
            assertEquals(listOf("clearBought l2 i8,i9"), repository.calls)
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            assertEquals(NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, 2), notice.text)
            assertNull(notice.onUndo)
        }

    @Test
    fun deletingPickedItemsHidesThemAtOnceAndSendsThemOnceUndoIsGone() =
        runTest {
            val model = model()

            model.onDeleteItems(setOf("i3", "i8"))

            assertEquals(setOf("i3", "i8"), model.uiState.first { it.removedItemIds.isNotEmpty() }.removedItemIds)
            assertEquals(emptyList(), repository.calls)
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            assertEquals(NoticeText.Counted(Res.plurals.shopping_list_select_items_deleted, 2), notice.text)
            notice.onKept()
            assertEquals(listOf("deleteItems l2 i3,i8"), repository.calls)
        }

    @Test
    fun leavingTheListSendsADeleteStillWaiting() =
        runTest {
            val model = model()

            model.onDeleteItem(ShoppingStates.items[2].item)
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            model.onLeave()
            // The snackbar going later sends nothing more.
            notice.onKept()

            assertEquals(listOf("deleteItem l2 i3"), repository.calls)
        }

    @Test
    fun aDeleteThatFailsShowsTheItemAgain() =
        runTest {
            val model = model()
            repository.failure = NeedsConnectionException()

            model.onDeleteItem(ShoppingStates.items[2].item)
            assertIs<ShoppingNotice.Done>(model.notices.first()).onKept()

            assertIs<ShoppingNotice.Failed>(model.notices.first())
            assertEquals(emptySet(), model.uiState.value.removedItemIds)
        }

    /** Weekly shop with [item] in the place of the one it changes, as the repository shows it next. */
    private fun show(item: ShownItem) {
        val items = ShoppingStates.items.map { if (it.item.id == item.item.id) item else it }
        repository.listState.value = LoadState.Content(ShoppingStates.listScreen(items), LOADED_AT)
    }

    @Test
    fun anItemTickedThenUntickedMovesOnceEachWay() =
        runTest {
            val model = model()
            val places = mutableListOf<String>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                model.uiState.collect { state ->
                    val groups = state.groups(checkNotNull(state.data))
                    places += if (groups.bought.any { it.item.id == "i1" }) "bought" else "produce of ${groups.toBuy.size}"
                }
            }
            val toBuy = ShoppingStates.items[0]
            val bought = toBuy.copy(item = toBuy.item.copy(boughtBy = "m1", boughtAt = LOADED_AT))

            // Each way the row waits where it is while the server is told, then the list has it where it goes.
            model.onSetBought(toBuy.item, bought = true)
            show(toBuy.copy(saving = true))
            show(bought)
            model.onSetBought(bought.item, bought = false)
            show(bought.copy(saving = true))
            show(toBuy)

            assertEquals(listOf("setBought l2 i1 true", "setBought l2 i1 false"), repository.calls)
            assertEquals(
                listOf("produce of 4", "produce of 4", "bought", "bought", "produce of 4"),
                places,
            )
        }

    @Test
    fun changesToItemsGoThroughTheOutboxOfflineToo() =
        runTest {
            val model = model()
            network.network.value = null
            val butter = ShoppingStates.items[4].item

            model.onAdd(NewItem("Cheese"))
            model.onSetBought(butter, bought = true)

            assertTrue(model.uiState.value.needsConnection)
            assertTrue(model.uiState.value.mayChangeItems)
            assertEquals(listOf("addItem l2 ${NewItem("Cheese")}", "setBought l2 i5 true"), repository.calls)
        }

    @Test
    fun theBoughtGroupStartsFoldedAndStaysOpenAsThePhoneRemembers() =
        runTest {
            val model = model()
            assertFalse(model.uiState.value.boughtOpen)

            model.onSetBoughtOpen(true)
            assertTrue(model.uiState.first { it.boughtOpen }.boughtOpen)

            model.onSetBoughtOpen(false)
            assertFalse(model.uiState.first { !it.boughtOpen }.boughtOpen)
        }

    @Test
    fun aDeletedItemIsHiddenAtOnceAndUndoBringsItBack() =
        runTest {
            val model = model()
            val milk = ShoppingStates.items[2].item

            model.onDeleteItem(milk)
            val undone = assertIs<ShoppingNotice.Done>(model.notices.first())
            assertEquals(NoticeText.Words(Res.string.shopping_list_list_screen_deleted, "Milk", "Weekly shop"), undone.text)
            assertEquals(setOf("i3"), model.uiState.value.removedItemIds)
            undone.onUndo!!()
            assertTrue(
                model.uiState.value.removedItemIds
                    .isEmpty(),
            )

            model.onDeleteItem(milk)
            assertIs<ShoppingNotice.Done>(model.notices.first()).onKept()
            assertEquals(listOf("deleteItem l2 i3"), repository.calls)
        }

    @Test
    fun whatWasAddedCanBeTakenBackWithAConnection() =
        runTest {
            val model = model()

            model.onAdd(NewItem("Cheese"))
            assertIs<ShoppingNotice.Done>(model.notices.first()).onUndo!!()
            assertEquals(listOf("addItem l2 ${NewItem("Cheese")}", "deleteItem l2 new-item"), repository.calls)

            network.network.value = null
            model.onAdd(NewItem("Ham"))
            assertNull(assertIs<ShoppingNotice.Done>(model.notices.first()).onUndo)
        }

    @Test
    fun anItemWhoseTickIsBeingSavedStaysAmongTheItemsToBuy() =
        runTest {
            val model = model()
            val tomatoes = ShoppingStates.items[0]

            model.onSetBought(tomatoes.item, bought = true)
            // The repository's answer while the tick is sent: Tomatoes as they were, with a spinner.
            val saving = tomatoes.copy(saving = true)
            repository.listState.value =
                LoadState.Content(ShoppingStates.listScreen(listOf(saving) + ShoppingStates.items.drop(1)), LOADED_AT)

            val state =
                model.uiState.first {
                    it.data!!
                        .shown.items
                        .first()
                        .saving
                }
            val toBuy = state.groups(state.data!!).toBuy.flatMap { group -> group.items.map { it.item.id } }
            assertTrue("i1" in toBuy)
            assertEquals(bought, model.shownBought())
            assertEquals(7, state.groups(state.data!!).toBuy.sumOf { it.items.size })
            assertEquals(listOf("setBought l2 i1 true"), repository.calls)
        }

    @Test
    fun theOutboxShowsWhatWaitsIsSentAndWasDropped() =
        runTest {
            val model = model()

            repository.waitingChangeCount.value = 3
            repository.sending.value = OutboxSending.Sending(3)
            repository.droppedChanges.value = listOf(DroppedChange("c1", "Butter"))
            val outbox = model.uiState.first { it.outbox.dropped.isNotEmpty() }.outbox
            assertEquals(3, outbox.waiting)
            assertEquals(OutboxSending.Sending(3), outbox.sending)

            model.onDismissDropped()

            assertEquals(listOf("dismissDroppedChanges"), repository.calls)
            assertTrue(
                model.uiState
                    .first { it.outbox.dropped.isEmpty() }
                    .outbox.dropped
                    .isEmpty(),
            )
        }

    @Test
    fun aViewOnlyMemberMayNotChangeTheItems() =
        runTest {
            repository.permissionsState.value = ShoppingStates.viewer
            val model = model()

            assertFalse(model.uiState.value.mayChangeItems)
        }
}
