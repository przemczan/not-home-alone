package com.nothomealone.shoppinglist

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.ShoppingModeContent
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** Shopping mode's own behaviour, on [ShoppingModeContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingModeScreenTest {
    private val events = mutableListOf<String>()

    private val batteries = ShoppingStates.item("i11", "Batteries", Category.Household, 4.0, ItemUnit.Pieces, note = "AA", addedBy = "m2")

    /** Weekly shop with Batteries, which Tomek added since shopping mode opened. */
    private val withBatteries =
        ShoppingStates.listState(
            items = ShoppingStates.items + batteries,
            seenItemIds = ShoppingStates.items.map { it.item.id }.toSet(),
        )

    private fun ComposeUiTest.showShoppingMode(uiState: ShoppingListUiState) {
        setContent {
            NhaTheme {
                ShoppingModeContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    onSeen = { events += "seen $it" },
                    actions =
                        ShoppingListActions(
                            onBack = { events += "done" },
                            onSetBought = { item, bought -> events += "bought ${item.name} $bought" },
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun checkbox(name: String) = hasContentDescription(name) and hasRole(Role.Checkbox)

    private fun row(name: String) = hasText(name) and hasRole(Role.Button)

    /** The node [matcher] finds, scrolled to: shopping mode's rows are tall. */
    private fun ComposeUiTest.scrolledTo(matcher: SemanticsMatcher) =
        onNode(hasScrollToIndexAction()).performScrollToNode(matcher).let { onNode(matcher) }

    @Test
    fun itTicksWhatIsToBuyAndShowsNothingElse() =
        runComposeUiTest {
            showShoppingMode(ShoppingStates.listState())

            onNode(hasSetTextAction()).assertDoesNotExist()
            scrolledTo(checkbox("Milk")).performClick()
            scrolledTo(checkbox("Coffee")).assertExists()
            onNode(row("Rice")).assertDoesNotExist()
            onNode(row("Done shopping")).performClick()

            assertEquals(listOf("bought Milk true", "done"), events)
        }

    @Test
    fun aLongCategoryNeverFolds() =
        runComposeUiTest {
            showShoppingMode(ShoppingStates.listState(items = List(12) { ShoppingStates.item("n$it", "Item $it", Category.Dairy) }))

            scrolledTo(row("Item 11")).assertExists()
        }

    @Test
    fun withNothingToBuyItSaysSo() =
        runComposeUiTest {
            showShoppingMode(ShoppingStates.listState(items = ShoppingStates.items.filter { it.item.bought }))

            onNode(hasText("Everything is bought")).assertExists()
        }

    @Test
    fun whatOthersAddedSinceItOpenedStandsOutAsNew() =
        runComposeUiTest {
            showShoppingMode(withBatteries)

            scrolledTo(row("Batteries") and hasText("New")).assertExists()
            onAllNodes(hasText("New")).assertCountEquals(1)
        }

    @Test
    fun openingAnItemSeesIt() =
        runComposeUiTest {
            showShoppingMode(withBatteries)

            scrolledTo(row("Batteries")).performClick()
            waitFor(hasText("Category"))

            assertEquals(listOf("seen i11"), events)
        }
}
