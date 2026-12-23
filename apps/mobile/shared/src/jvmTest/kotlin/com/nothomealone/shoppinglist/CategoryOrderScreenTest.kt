package com.nothomealone.shoppinglist

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.ui.CategoryOrderActions
import com.nothomealone.shoppinglist.ui.CategoryOrderContent
import com.nothomealone.shoppinglist.ui.CategoryOrderUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The category order's own behaviour, on [CategoryOrderContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class CategoryOrderScreenTest {
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showOrder(uiState: CategoryOrderUiState) {
        setContent {
            NhaTheme {
                CategoryOrderContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    actions =
                        CategoryOrderActions(
                            onReorder = { order, moved -> events += "$moved dragged to ${order.indexOf(moved)}" },
                            onMove = { category, by -> events += "$category by $by" },
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.tap(text: String) {
        onNode(button(text)).performClick()
        waitForIdle()
    }

    /** Drags the end of the Dairy row, where its handle is, down by two rows. */
    private fun ComposeUiTest.dragDairyDown() {
        onNode(button("Dairy")).performTouchInput {
            down(centerRight.copy(x = right - 24.dp.toPx()))
            repeat(8) { moveBy(center.copy(x = 0f, y = height / 4f)) }
            up()
        }
        waitForIdle()
    }

    @Test
    fun aRowIsDraggedByItsHandle() =
        runComposeUiTest {
            showOrder(ShoppingStates.orderState())

            dragDairyDown()

            assertEquals(listOf("Dairy dragged to 3"), events)
        }

    @Test
    fun aFoundCategoryMovesFromItsPanelOnlyWhereItCanGo() =
        runComposeUiTest {
            showOrder(ShoppingStates.orderState())

            onNode(hasSetTextAction()).performTextInput("prod")
            waitFor(button("Produce"))
            tap("Produce")
            waitFor(hasText("Number 1 of 11. Match the way you walk through the shop."))
            onNode(button("Move up")).assertDoesNotExist()
            onNode(button("First")).assertDoesNotExist()
            tap("Last")

            assertEquals(listOf("Produce by ${Category.entries.lastIndex}"), events)
        }

    @Test
    fun whoMayNotChangeTheOrderOnlyLooksAtIt() =
        runComposeUiTest {
            showOrder(ShoppingStates.orderState(permissions = ShoppingStates.viewer))
            dragDairyDown()

            tap("Bakery")

            onNode(hasText("Number 4 of 11")).assertExists()
            onNode(hasText("You can look at the order, but not change it.")).assertExists()
            onNode(button("Move up")).assertDoesNotExist()
            assertEquals(emptyList(), events)
        }

    @Test
    fun offlineThePanelSaysTheOrderNeedsAConnection() =
        runComposeUiTest {
            showOrder(ShoppingStates.orderState(offline = true))

            tap("Bakery")

            onNode(hasText("You're offline. Changing the order needs a connection.")).assertExists()
            onNode(button("Move up")).assertDoesNotExist()
        }
}
