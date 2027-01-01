package com.nothomealone.shoppinglist

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.SystemBack
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_list_screen_deleted
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.ui.ListActions
import com.nothomealone.shoppinglist.ui.NoticeText
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.shoppinglist.ui.ShoppingNotices
import com.nothomealone.shoppinglist.ui.rememberListItemActions
import com.nothomealone.ui.components.AboveDock
import com.nothomealone.ui.components.SNACKBAR_WITH_ACTION_DURATION_MILLIS
import com.nothomealone.ui.components.assertMinimumTouchTarget
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.receiveAsFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** One list's own behaviour, on [ShoppingListContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenTest {
    private val events = mutableListOf<String>()
    private val field = hasSetTextAction() and hasContentDescription("Add an item")
    private val sendToChat = FakeSendToChat()
    private val back = SystemBack()
    private var uiState by mutableStateOf(ShoppingStates.listState())

    private fun ComposeUiTest.showList(state: ShoppingListUiState = ShoppingStates.listState()) {
        uiState = state
        val router = fakeItemActionRouter(sendToChat)
        setContent {
            back.Provide {
                NhaTheme {
                    val snackbar = rememberSnackbarHostState()
                    ShoppingListContent(
                        uiState = uiState,
                        snackbar = snackbar,
                        itemActions =
                            uiState.data
                                ?.shown
                                ?.list
                                ?.let { rememberListItemActions(it, NoNavigation, snackbar, router) },
                        actions =
                            ShoppingListActions(
                                onAdd = { events += "add ${it.name}" },
                                onSetBought = { item, bought -> events += "bought ${item.name} $bought" },
                                onEdit = { item, changes -> events += "edit ${item.name} $changes" },
                                onDeleteItem = { events += "delete ${it.name}" },
                                onItemGone = { events += "gone" },
                                onToggleFavourite = { events += "star $it" },
                                onDeleteItems = { events += "delete ${it.sorted()}" },
                                onBack = { events += "back" },
                                onClearBought = { events += "clear ${it.sorted()}" },
                                onDismissDropped = { events += "dismiss dropped" },
                                list = ListActions(onRestore = { events += "restore ${it.id}" }),
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun iconButton(label: String) = hasContentDescription(label) and hasRole(Role.Button)

    private fun checkbox(name: String) = hasContentDescription(name) and hasRole(Role.Checkbox)

    private fun ComposeUiTest.tap(text: String) {
        onNode(button(text)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.tapInPanel(text: String) {
        onNode(button(text)).performScrollTo()
        tap(text)
    }

    private fun ComposeUiTest.openItem(name: String) {
        tap(name)
        waitFor(hasText("Category"))
    }

    private fun ComposeUiTest.hold(name: String) {
        onNode(button(name)).performTouchInput { longClick() }
        waitFor(hasText(name) and isHeading())
        waitForIdle()
    }

    private fun ComposeUiTest.openListOptions() {
        onNode(iconButton("More options")).performClick()
        waitFor(hasText("History"))
        waitForIdle()
    }

    private fun ComposeUiTest.scrollToRow(text: String) = onNode(hasScrollToIndexAction()).performScrollToNode(hasText(text))

    private fun ComposeUiTest.assertGone(vararg texts: String) = texts.forEach { onNode(button(it)).assertDoesNotExist() }

    @Test
    fun addingKeepsTheFieldReadyForTheNextItem() =
        runComposeUiTest {
            showList()

            onNode(field).performTextInput("Cheese")
            onNode(field).performImeAction()
            waitForIdle()

            assertEquals(listOf("add Cheese"), events)
            onNode(field).assertIsFocused()
        }

    @Test
    fun typingFindsWhatIsOnTheListAndOffersToAddIt() =
        runComposeUiTest {
            val items =
                ShoppingStates.items.map {
                    if (it.item.id == "i3") ShoppingStates.item("i3", "Milk", Category.Dairy, bought = true) else it
                }
            showList(ShoppingStates.listState(items = items, boughtOpen = false))

            onNode(field).performTextInput("but")
            waitFor(button("Butter") and hasText("Already on the list"))
            onNode(button("Add “but”")).assertExists()

            // Bought already, so the family's Milk can be added again.
            onNode(field).performTextReplacement("mil")
            waitFor(button("Milk") and hasText("Bought"))
            onNode(button("Milk") and hasText("Dairy")).performClick()
            waitForIdle()

            assertEquals(listOf("add Milk"), events)
        }

    @Test
    fun theCircleTicksAnItem() =
        runComposeUiTest {
            showList()
            onNode(hasText("7 to buy · 3 bought")).assertExists()

            onNode(checkbox("Tomatoes")).performClick()

            assertEquals(listOf("bought Tomatoes true"), events)
        }

    @Test
    fun clearingTheBoughtItemsAsksFirstAndClearsOnlyThoseAskedAbout() =
        runComposeUiTest {
            showList()
            openListOptions()
            tapInPanel("Clear bought items")
            waitFor(hasText("Clear 3 bought items?"))

            // Milk is bought while the question is open.
            uiState =
                ShoppingStates.listState(
                    items =
                        ShoppingStates.items.map {
                            if (it.item.id == "i3") ShoppingStates.item("i3", "Milk", Category.Dairy, bought = true) else it
                        },
                )
            waitForIdle()
            onNode(hasText("Clear 3 bought items?")).assertExists()
            tap("Clear")

            assertEquals(listOf("clear [i10, i8, i9]"), events)
        }

    private fun ComposeUiTest.startSelecting() {
        openListOptions()
        tapInPanel("Select items")
        waitFor(hasText("0 selected"))
    }

    @Test
    fun pickedItemsAreDeletedTogetherOnceAsked() =
        runComposeUiTest {
            showList(ShoppingStates.listState(boughtOpen = false))
            startSelecting()
            onNode(checkbox("Tomatoes")).assertDoesNotExist()

            tap("Tomatoes")
            tap("Milk")
            tap("Tomatoes")
            // Scrolled to, it may stand under the dock, where a tap wouldn't reach it.
            scrollToRow("Rice")
            onNode(button("Rice")).performSemanticsAction(SemanticsActions.OnClick)
            waitForIdle()
            onNode(hasText("2 selected")).assertExists()
            tap("Delete 2 items")
            waitFor(hasText("Delete 2 items?"))
            assertEquals(emptyList(), events)
            tap("Delete")

            assertEquals(listOf("delete [i3, i8]"), events)
            waitFor(hasText("7 to buy · 3 bought"))
        }

    @Test
    fun selectAllPicksOnlyWhatTheMemberMayDelete() =
        runComposeUiTest {
            showList(ShoppingStates.listState(permissions = ShoppingStates.child))
            startSelecting()

            onNode(hasText("Tomatoes") and hasText("Someone else added it")).assertHasNoClickAction()
            tap("Select all")
            onNode(hasText("2 selected")).assertExists()
            tap("Clear the selection")
            onNode(hasText("0 selected")).assertExists()

            // Without a connection nothing can be deleted, so selecting ends.
            uiState = ShoppingStates.listState(permissions = ShoppingStates.child, offline = true)
            waitForIdle()
            onNode(checkbox("Bananas")).assertExists()
        }

    @Test
    fun backEndsSelectingBeforeItLeavesTheList() =
        runComposeUiTest {
            showList()
            startSelecting()

            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasText("7 to buy · 3 bought")).assertExists()
            assertEquals(0, back.leaves)
        }

    @Test
    fun withNothingBoughtThereIsNothingToClear() =
        runComposeUiTest {
            showList(ShoppingStates.listState(items = ShoppingStates.items.filterNot { it.item.bought }))
            openListOptions()
            assertGone("Clear bought items")
        }

    @Test
    fun anItemWhoseTickIsBeingSavedShowsASpinnerInPlaceOfItsCircle() =
        runComposeUiTest {
            showList(ShoppingStates.listState(items = listOf(ShoppingStates.items[2].copy(saving = true))))

            onNode(hasContentDescription("Saving Milk…")).assertExists()
            onNode(checkbox("Milk")).assertDoesNotExist()
        }

    @Test
    fun theNewestNoticeTakesThePlaceOfTheOneShowing() =
        runComposeUiTest {
            val notices = Channel<ShoppingNotice>(Channel.UNLIMITED)
            val shown = notices.receiveAsFlow()

            fun delete(name: String) {
                val text = NoticeText.Words(Res.string.shopping_list_list_screen_deleted, name, "Weekly shop")
                notices.trySend(ShoppingNotice.Done(text, onUndo = {}, onKept = { events += "sent $name" }))
            }
            setContent {
                NhaTheme {
                    val snackbar = rememberSnackbarHostState()
                    ShoppingNotices(shown, snackbar)
                    AboveDock(snackbar = snackbar, nextStep = null, hasNextStep = false, onNextStepHeight = {})
                }
            }

            delete("Milk")
            waitFor(hasText("Milk deleted from Weekly shop"))
            val before = mainClock.currentTime
            delete("Eggs")
            waitFor(hasText("Eggs deleted from Weekly shop"))

            assertTrue(mainClock.currentTime - before < SNACKBAR_WITH_ACTION_DURATION_MILLIS / 2, "Eggs waited for Milk's time to run out")
            assertEquals(listOf("sent Milk"), events)
        }

    @Test
    fun aViewOnlyMemberReadsAnItemsNoteInFull() =
        runComposeUiTest {
            val note = "The one from the market. ".repeat(20).trim()
            val cheese = ShoppingStates.item("n1", "Cheese", Category.Dairy, note = note)
            showList(ShoppingStates.listState(items = listOf(cheese), permissions = ShoppingStates.viewer))

            openItem("Cheese")

            val height = onNode(hasText(note) and !hasRole(Role.Button)).fetchSemanticsNode().size.height
            assertTrue(height > with(density) { 72.dp.roundToPx() }, "The note is cut to one line")
        }

    @Test
    fun onlyBoughtFoldsNeverWhatIsStillToBuy() =
        runComposeUiTest {
            val toBuy = List(7) { ShoppingStates.item("n$it", "Item $it", Category.Dairy) }
            val bought = List(7) { ShoppingStates.item("b$it", "Bought $it", Category.Dairy, bought = true) }
            showList(ShoppingStates.listState(items = toBuy + bought))

            scrollToRow("Item 6")
            assertGone("2 more in Dairy")
            scrollToRow("2 more in Bought")
        }

    @Test
    fun aOneLineItemIs56DpHighAndItsCircleStillAFullTouchTarget() =
        runComposeUiTest {
            showList(ShoppingStates.listState(items = listOf(ShoppingStates.item("n1", "Cheese", Category.Dairy))))

            onNode(button("Cheese")).assertHeightIsEqualTo(56.dp)
            onNode(checkbox("Cheese")).assertMinimumTouchTarget()
        }

    @Test
    fun aLongListJumpsToACategory() =
        runComposeUiTest {
            showList(
                ShoppingStates.listState(
                    items =
                        Category.entries.flatMap { category ->
                            List(4) { ShoppingStates.item("${category.key}$it", "${category.key} $it", category) }
                        },
                ),
            )
            waitFor(button("Jump to a category"))
            assertGone("household 0")
            tap("Jump to a category")
            tapInPanel("Household")

            waitFor(button("household 0"))
        }

    @Test
    fun holdingAnItemOffersFavouriteAndDelete() =
        runComposeUiTest {
            showList()

            hold("Milk")
            tap("Remove from favourites")
            hold("Bread")
            tap("Delete the item")

            assertEquals(listOf("star Milk", "delete Bread"), events)
        }

    @Test
    fun starringFromTheFormKeepsWhatWasChanged() =
        runComposeUiTest {
            showList()

            openItem("Milk")
            onNode(hasSetTextAction() and hasContentDescription("Quantity")).performTextReplacement("3")
            tapInPanel("Remove from favourites")
            tap("Save the item")

            assertEquals(listOf("star Milk", "edit Milk ${ItemChanges(quantity = FieldChange.Set(3.0))}"), events)
        }

    @Test
    fun whatWasFoundShowsAgainOnceTheSameTextIsTypedAgain() =
        runComposeUiTest {
            showList()
            val addTyped = button("Add “Cheese”")

            onNode(field).performTextInput("Cheese")
            waitFor(addTyped)
            onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Dismiss)).performSemanticsAction(SemanticsActions.Dismiss)
            waitForIdle()
            onNode(addTyped).assertDoesNotExist()
            onNode(field).performTextReplacement("Che")
            waitForIdle()
            onNode(field).performTextReplacement("Cheese")

            waitFor(addTyped)
        }

    @Test
    fun aNewItemIsAddedFromTheForm() =
        runComposeUiTest {
            showList()

            onNode(iconButton("Add with details")).performClick()
            waitFor(button("Add the item"))
            onNode(button("Add the item")).assertIsNotEnabled()
            onNode(hasSetTextAction() and hasContentDescription("Item name")).performTextInput("Cheese")
            tap("Add the item")

            assertEquals(listOf("add Cheese"), events)
        }

    @Test
    fun closingWithUnsavedChangesAsksFirst() =
        runComposeUiTest {
            showList()

            openItem("Milk")
            onNode(hasSetTextAction() and hasContentDescription("Item name")).performTextReplacement("Oat milk")
            onNode(iconButton("Close")).performClick()
            waitFor(hasText("Discard your changes?"))
            tap("Discard the changes")

            waitFor(field)
            assertEquals(emptyList(), events)
        }

    @Test
    fun anItemSomeoneDeletedMeanwhileCloses() =
        runComposeUiTest {
            showList()

            openItem("Milk")
            uiState = ShoppingStates.listState(items = ShoppingStates.items.filterNot { it.item.name == "Milk" })

            waitFor(field)
            assertEquals(listOf("gone"), events)
        }

    @Test
    fun offlineTheItemsCanBeChangedButNothingDeletedOrCleared() =
        runComposeUiTest {
            showList(ShoppingStates.listState(offline = true, fromOfflineCopy = true, outbox = OutboxStatus(waiting = 3)))
            onNode(hasText("Offline · 3 changes to send")).assertExists()

            onNode(checkbox("Milk")).assertIsEnabled().performClick()
            onNode(field).performTextInput("Cheese")
            onNode(field).performImeAction()
            onNode(iconButton("Close")).performClick()
            waitForIdle()
            openItem("Milk")
            assertGone("Delete the item", "Remove from favourites")
            onNode(hasText("You're offline. Deleting and favourites need a connection.")).assertExists()
            onNode(hasSetTextAction() and hasContentDescription("Quantity")).performTextReplacement("3")
            tap("Save the item")

            assertEquals(
                listOf("bought Milk true", "add Cheese", "edit Milk ${ItemChanges(quantity = FieldChange.Set(3.0))}"),
                events,
            )
            openListOptions()
            assertGone("Clear bought items")
        }

    @Test
    fun theStatusSaysTheWaitingChangesAreSentAndTheDroppedOnesAreNamedUntilDismissed() =
        runComposeUiTest {
            showList(ShoppingStates.listState(outbox = OutboxStatus(waiting = 3, sending = OutboxSending.Sending(3))))
            onNode(hasText("Sending 3 changes…")).assertExists()

            uiState = ShoppingStates.listState(outbox = OutboxStatus(dropped = listOf(DroppedChange("c1", "Butter"))))
            waitFor(button("1 change couldn't be saved") and hasText("Butter"))
            tap("1 change couldn't be saved")
            tap("Dismiss")

            assertEquals(listOf("dismiss dropped"), events)
        }

    @Test
    fun aViewOnlyMemberFindsAndReads() =
        runComposeUiTest {
            showList(ShoppingStates.listState(permissions = ShoppingStates.viewer))
            onNode(hasText("7 to buy · 3 bought · View only")).assertExists()
            onNode(checkbox("Milk")).assertIsNotEnabled()
            onNode(iconButton("Add with details")).assertDoesNotExist()

            onNode(hasSetTextAction() and hasContentDescription("Find an item")).performTextInput("zzz")
            waitFor(hasText("Nothing on the list has that name"))
            onNode(iconButton("Clear what you typed")).performTouchInput { click() }
            waitFor(button("Milk"))
            openItem("Milk")

            onNode(hasText("the 3.2% one") and !hasRole(Role.Button)).assertExists()
            onNode(hasSetTextAction() and hasContentDescription("Item name")).assertDoesNotExist()
            assertGone("Save the item", "Delete the item")
        }

    @Test
    fun anArchivedListIsReadOnlyWithRestoreInTheDock() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true))
            onNode(hasText("Archived", substring = true)).assertExists()
            onNode(checkbox("Milk")).assertIsNotEnabled()
            onNode(field).assertDoesNotExist()

            tap("Restore the list")

            assertEquals(listOf("restore l2"), events)
        }

    @Test
    fun theOptionsSendTheListToChat() =
        runComposeUiTest {
            showList()
            openListOptions()
            tapInPanel("Send to chat")
            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.SHOPPING_LIST, "l2"), "Weekly shop")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateListIsNotOfferedToChat() =
        runComposeUiTest {
            showList(ShoppingStates.listState(isPrivate = true))
            openListOptions()
            assertGone("Send to chat")
        }
}
