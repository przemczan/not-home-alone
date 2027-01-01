package com.nothomealone.shoppinglist

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shoppinglist.ui.ShoppingHistoryActions
import com.nothomealone.shoppinglist.ui.ShoppingHistoryContent
import com.nothomealone.shoppinglist.ui.ShoppingHistoryUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The history's own behaviour, on [ShoppingHistoryContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingHistoryScreenTest {
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showHistory(uiState: ShoppingHistoryUiState) {
        setContent {
            NhaTheme {
                ShoppingHistoryContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    now = { LOADED_AT },
                    actions =
                        ShoppingHistoryActions(
                            onAdd = { suggestion, list -> events += "add ${suggestion.name} to ${list.id}" },
                            onToggleFavourite = { events += "star ${it.name}" },
                            onRemove = { events += "remove ${it.name}" },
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

    private fun ComposeUiTest.assertGone(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    @Test
    fun aNameIsFoundAndAddedToThePickedList() =
        runComposeUiTest {
            showHistory(ShoppingStates.historyState())
            onNode(button("Bread") and hasText("Bought once, last on 15 December")).assertExists()

            onNode(hasSetTextAction()).performTextInput("bre")
            waitFor(button("Bread"))
            assertGone("Milk")
            tap("Bread")
            waitFor(hasText("Which list"))
            onNode(hasText("Pharmacy") and hasRole(Role.RadioButton)).performClick()
            tap("Add to the list")

            assertEquals(listOf("add Bread to l1"), events)
        }

    @Test
    fun manyListsArePickedFromRows() =
        runComposeUiTest {
            showHistory(ShoppingStates.historyState(lists = List(8) { ShoppingStates.list("n$it", "List $it") }))

            tap("Milk")
            onNode(button("Which list") and hasText("List 0")).performClick()
            waitFor(button("List 7"))
            onNode(button("List 7")).performScrollTo()
            tap("List 7")
            waitFor(button("Add to the list"))
            tap("Add to the list")

            assertEquals(listOf("add Milk to n7"), events)
        }

    @Test
    fun aFavouriteIsUnstarredAndTheHistoryOfOneNeverBoughtIsNotRemoved() =
        runComposeUiTest {
            showHistory(ShoppingStates.historyState())

            tap("Milk")
            tap("Remove from the history")
            tap("Coffee")
            onNode(hasText("Pantry · Not bought yet")).assertExists()
            assertGone("Remove from the history")
            tap("Remove from favourites")

            assertEquals(listOf("remove Milk", "star Coffee"), events)
        }

    @Test
    fun offlineOnlyAddingIsLeftAndItSaysWhy() =
        runComposeUiTest {
            showHistory(ShoppingStates.historyState(offline = true))

            tap("Milk")

            onNode(button("Add to the list")).assertExists()
            onNode(hasText("You're offline. Deleting and favourites need a connection.")).assertExists()
            assertGone("Remove from favourites", "Remove from the history")
        }

    @Test
    fun aViewOnlyMemberOnlyLooks() =
        runComposeUiTest {
            showHistory(ShoppingStates.historyState(permissions = ShoppingStates.viewer))

            tap("Milk")

            onNode(hasText("Dairy · Bought 12 times, last on 14 December")).assertExists()
            assertGone(
                "Add to the list",
                "Remove from favourites",
                "Remove from the history",
                "Add a list first. Then you can add this from here.",
            )
        }
}
