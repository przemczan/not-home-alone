package com.nothomealone.shoppinglist

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.ui.ListActions
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** One list's own behaviour (design 6.2–6.5), on [ShoppingListContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenTest {
    private val events = mutableListOf<String>()
    private val quickAdd = hasSetTextAction() and hasContentDescription("Add an item")

    private fun ComposeUiTest.showList(uiState: ShoppingListUiState) {
        setContent {
            NhaTheme {
                ShoppingListContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    actions =
                        ShoppingListActions(
                            onAdd = { events += "add ${it.name}" },
                            onSetBought = { item, bought -> events += "bought ${item.name} $bought" },
                            onEdit = { item, changes -> events += "edit ${item.name} $changes" },
                            onClearBought = { events += "clear" },
                            onDismissDropped = { events += "dismiss dropped" },
                            list = ListActions(onArchive = { events += "archive ${it.id}" }),
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun checkbox(name: String) = hasContentDescription(name) and hasRole(Role.Checkbox)

    private fun row(name: String) = hasText(name) and hasRole(Role.Button)

    /** "Clear bought items", under the items, scrolled to. */
    private fun ComposeUiTest.clearBought(): SemanticsNodeInteraction {
        val button = hasText("Clear bought items") and hasRole(Role.Button)
        onNode(hasScrollToIndexAction()).performScrollToNode(button)
        return onNode(button)
    }

    private fun ComposeUiTest.openSheet(name: String) {
        onNode(row(name)).performClick()
        waitFor(hasText("Category"))
        waitForIdle()
    }

    @Test
    fun quickAddKeepsFocusAfterSending() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            onNode(quickAdd).performClick()
            onNode(quickAdd).performTextInput("Cheese")
            onNode(quickAdd).performImeAction()
            waitForIdle()

            assertEquals(listOf("add Cheese"), events)
            onNode(quickAdd).assertTextEquals("Add an item", "", includeEditableText = true)
            onNode(quickAdd).assertIsFocused()

            onNode(quickAdd).performTextInput("mil")
            onNode(hasText("Milk") and hasRole(Role.Button) and hasText("Favourite")).performClick()
            waitForIdle()
            assertEquals(listOf("add Cheese", "add Milk"), events)
            onNode(quickAdd).assertIsFocused()
        }

    @Test
    fun aViewOnlyMemberSeesTheItemsReadOnly() =
        runComposeUiTest {
            showList(ShoppingStates.listState(permissions = ShoppingStates.viewer))

            onNode(quickAdd).assertDoesNotExist()
            onNode(checkbox("Milk")).assertIsNotEnabled()

            openSheet("Milk")
            onNode(hasText("the 3.2% one")).assertExists()
            onNode(hasText("Save the item")).assertDoesNotExist()
            onNode(hasText("Delete the item")).assertDoesNotExist()
            onNode(hasSetTextAction() and hasContentDescription("Item name")).assertDoesNotExist()
        }

    @Test
    fun offlineTheListChangesAreOffWhileTickingAndAddingWork() =
        runComposeUiTest {
            showList(ShoppingStates.listState(offline = true))

            onNode(checkbox("Milk")).assertIsEnabled().performClick()
            onNode(quickAdd).performTextInput("Cheese")
            onNode(quickAdd).performImeAction()
            waitForIdle()
            assertEquals(listOf("bought Milk true", "add Cheese"), events)
            clearBought().assertIsNotEnabled()

            onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Archive"))
            onNode(hasText("Archive") and hasRole(Role.Button)).assertIsNotEnabled()
            onNode(hasText("Delete the list") and hasRole(Role.Button)).assertIsNotEnabled()
        }

    @Test
    fun offlineAnItemCanBeEditedButNotDeleted() =
        runComposeUiTest {
            showList(ShoppingStates.listState(fromOfflineCopy = true))

            openSheet("Milk")
            onNode(hasText("Delete the item") and hasRole(Role.Button)).assertIsNotEnabled()
            onNode(hasText("Remove from favourites") and hasRole(Role.Button)).assertIsNotEnabled()
            onNode(hasSetTextAction() and hasContentDescription("Quantity")).performTextReplacement("3")
            onNode(hasText("Save the item") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("edit Milk ${ItemChanges(quantity = FieldChange.Set(3.0))}"), events)
        }

    @Test
    fun offlineTheBarCountsTheWaitingChangesThenSaysTheyAreSent() =
        runComposeUiTest {
            var uiState by mutableStateOf(ShoppingStates.listState(offline = true, outbox = OutboxStatus(waiting = 3)))
            setContent {
                NhaTheme {
                    ShoppingListContent(uiState = uiState, actions = ShoppingListActions(), snackbar = rememberSnackbarHostState())
                }
            }

            waitFor(hasText("You're offline. 3 changes will be sent when you're back online."))
            uiState = ShoppingStates.listState(outbox = OutboxStatus(waiting = 3, sending = OutboxSending.Sending(3)))
            waitFor(hasText("Sending 3 changes…"))
            onNode(hasText("You're offline.", substring = true)).assertDoesNotExist()
        }

    @Test
    fun theDroppedChangesAreNamedUntilDismissed() =
        runComposeUiTest {
            showList(ShoppingStates.listState(outbox = OutboxStatus(dropped = listOf(DroppedChange("c1", "Butter")))))

            onNode(hasText("1 offline change couldn't be applied: Butter")).assertExists()
            onNode(hasText("Dismiss") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("dismiss dropped"), events)
        }

    @Test
    fun closingWithUnsavedChangesAsksFirst() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            openSheet("Milk")
            onNode(hasSetTextAction() and hasContentDescription("Item name")).performTextReplacement("Oat milk")
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()

            waitFor(hasText("Discard your changes?"))
            onNode(hasText("Discard") and hasRole(Role.Button)).performClick()
            waitForIdle()
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
            assertEquals(emptyList(), events)
        }

    @Test
    fun aWaitingItemSaysSoAndClearingGoesToTheModel() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            onNode(hasText("Butter") and hasText("Waiting to be sent") and hasRole(Role.Button)).assertExists()
            onNode(row("Milk") and hasText("Waiting to be sent")).assertDoesNotExist()

            clearBought().performClick()
            assertEquals(listOf("clear"), events)
        }

    @Test
    fun theSlidersOpenANewItemWithTheNameTyped() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            onNode(quickAdd).performTextInput("Cheese")
            onNode(hasContentDescription("More details")).performClick()
            waitFor(hasText("New item"))
            onNode(hasText("Add the item") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("add Cheese"), events)
        }
}
