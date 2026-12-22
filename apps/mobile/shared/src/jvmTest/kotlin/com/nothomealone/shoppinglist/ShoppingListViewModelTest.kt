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
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingItem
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
    fun clearingHidesTheBoughtItemsAndSendsOnlyOnceTheSnackbarGoes() =
        runTest {
            val model = model()

            model.onClearBought()
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            assertEquals(NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, 3), notice.text)
            assertTrue(model.shownBought().isEmpty())
            assertTrue(repository.calls.isEmpty())

            notice.onKept()
            assertEquals(listOf("clearBought l2 i10,i8,i9"), repository.calls)
            assertTrue(model.shownBought().isEmpty())
        }

    @Test
    fun anItemTickedOffDuringTheUndoWindowIsNotCleared() =
        runTest {
            val model = model()

            model.onClearBought()
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            // Milk is ticked off by another member while the snackbar shows: it shows as bought.
            repository.listState.value =
                LoadState.Content(
                    ShoppingStates.listScreen(
                        ShoppingStates.items.map {
                            if (it.item.id == "i3") ShoppingStates.item("i3", "Milk", Category.Dairy, bought = true) else it
                        },
                    ),
                    LOADED_AT,
                )
            assertEquals(setOf("i3"), model.shownBought())
            notice.onKept()

            assertEquals(listOf("clearBought l2 i10,i8,i9"), repository.calls)
        }

    @Test
    fun undoBringsTheItemsBackAndSendsNothing() =
        runTest {
            val model = model()

            model.onClearBought()
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            notice.onUndo!!()
            model.onLeave()

            assertEquals(bought, model.shownBought())
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun leavingTheListSendsTheClearStillWaiting() =
        runTest {
            val model = model()

            model.onClearBought()
            val notice = assertIs<ShoppingNotice.Done>(model.notices.first())
            model.onLeave()
            // The snackbar going later sends nothing more.
            notice.onKept()

            assertEquals(listOf("clearBought l2 i10,i8,i9"), repository.calls)
        }

    @Test
    fun aClearThatFailsShowsTheItemsAgain() =
        runTest {
            val model = model()
            repository.failure = NeedsConnectionException()

            model.onClearBought()
            assertIs<ShoppingNotice.Done>(model.notices.first()).onKept()

            assertIs<ShoppingNotice.Failed>(model.notices.first())
            assertEquals(bought, model.shownBought())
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
    fun theBoughtGroupStartsOpenAndStaysClosedAsThePhoneRemembers() =
        runTest {
            val model = model()
            assertTrue(model.uiState.value.boughtOpen)

            model.onSetBoughtOpen(false)
            assertFalse(model.uiState.first { !it.boughtOpen }.boughtOpen)

            model.onSetBoughtOpen(true)
            assertTrue(model.uiState.first { it.boughtOpen }.boughtOpen)
        }

    /** Tomatoes bought by Anna: the server's answer to her tick, as the list loads again. */
    private fun answerTomatoesBought() {
        val tomatoes = ShoppingStates.items[0]
        val ticked = tomatoes.copy(item = tomatoes.item.copy(boughtBy = "m1", boughtAt = LOADED_AT))
        repository.listState.value =
            LoadState.Content(ShoppingStates.listScreen(listOf(ticked) + ShoppingStates.items.drop(1)), LOADED_AT)
    }

    @Test
    fun aTickedItemKeepsItsPlaceUntilTheMemberLeaves() =
        runTest {
            val model = model()

            model.onSetBought(ShoppingStates.items[0].item, bought = true)
            answerTomatoesBought()
            assertEquals(bought, model.shownBought())

            // Clear takes what shows under Bought, so not the item just ticked.
            model.onClearBought()
            model.onLeave()

            assertEquals(listOf("setBought l2 i1 true", "clearBought l2 i10,i8,i9"), repository.calls)
            assertEquals(setOf("i1"), model.shownBought())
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

    /** Weekly shop with [added] after its items, as when another member adds them meanwhile. */
    private fun addToTheList(vararg added: ShownItem) {
        repository.listState.value = LoadState.Content(ShoppingStates.listScreen(ShoppingStates.items + added), LOADED_AT)
    }

    private fun ShoppingListViewModel.isNew(itemId: String): Boolean {
        val item: ShoppingItem =
            uiState.value.data!!
                .shown.items
                .first { it.item.id == itemId }
                .item
        return uiState.value.isNew(item)
    }

    @Test
    fun inShoppingModeWhatOthersAddIsNewUntilTickedOrOpened() =
        runTest {
            val model = model()
            model.startShoppingMode()

            addToTheList(
                ShoppingStates.item("i11", "Batteries", Category.Household, addedBy = "m2"),
                ShoppingStates.item("i12", "Toothpaste", Category.PersonalCare, addedBy = "m2"),
                ShoppingStates.item("i13", "Cheese", Category.Dairy, addedBy = "m1"),
            )
            model.uiState.first { state ->
                state.data!!
                    .shown.items.size == ShoppingStates.items.size + 3
            }

            assertTrue(model.isNew("i11"))
            assertTrue(model.isNew("i12"))
            // The member's own add, and what was on the list already, are not new.
            assertFalse(model.isNew("i13"))
            assertFalse(model.isNew("i2"))

            model.onSetBought(
                model.uiState.value.data!!
                    .shown.items
                    .first { it.item.id == "i11" }
                    .item,
                bought = true,
            )
            model.onSeen("i12")

            assertFalse(model.isNew("i11"))
            assertFalse(model.isNew("i12"))
        }

    @Test
    fun outsideShoppingModeNothingIsNew() =
        runTest {
            val model = model()

            addToTheList(ShoppingStates.item("i11", "Batteries", Category.Household, addedBy = "m2"))
            model.uiState.first { state ->
                state.data!!
                    .shown.items.size == ShoppingStates.items.size + 1
            }

            assertFalse(model.isNew("i11"))
        }

    @Test
    fun startingShoppingModeAgainKeepsWhatWasSeen() =
        runTest {
            val model = model()
            model.startShoppingMode()
            addToTheList(ShoppingStates.item("i11", "Batteries", Category.Household, addedBy = "m2"))
            model.uiState.first { state ->
                state.data!!
                    .shown.items.size == ShoppingStates.items.size + 1
            }

            model.startShoppingMode()

            assertTrue(model.isNew("i11"))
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
