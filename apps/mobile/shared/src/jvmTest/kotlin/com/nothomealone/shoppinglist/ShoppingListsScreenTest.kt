package com.nothomealone.shoppinglist

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.MainTabs
import com.nothomealone.shoppinglist.ui.ListActions
import com.nothomealone.shoppinglist.ui.ListLinks
import com.nothomealone.shoppinglist.ui.ShoppingListsActions
import com.nothomealone.shoppinglist.ui.ShoppingListsContent
import com.nothomealone.shoppinglist.ui.ShoppingListsUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The lists screen's own behaviour, on [ShoppingListsContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingListsScreenTest {
    private val events = mutableListOf<String>()

    private fun ComposeUiTest.showLists(uiState: ShoppingListsUiState) {
        setContent {
            NhaTheme {
                CompositionLocalProvider(LocalMainTabs provides MainTabs(emptyList(), more = null)) {
                    ShoppingListsContent(
                        uiState = uiState,
                        snackbar = rememberSnackbarHostState(),
                        actions =
                            ShoppingListsActions(
                                onOpenList = { events += "open $it" },
                                onCreate = { name, isPrivate -> events += "create $name private=$isPrivate" },
                                list = ListActions(onArchive = { events += "archive ${it.id}" }),
                                links = ListLinks(onShop = {}),
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun iconButton(label: String) = hasContentDescription(label) and hasRole(Role.Button)

    private fun ComposeUiTest.tap(text: String) {
        onNode(button(text)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.hold(name: String) {
        onNode(button(name)).performTouchInput { longClick() }
        waitFor(hasText(name) and isHeading())
        waitForIdle()
    }

    private fun ComposeUiTest.assertGone(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    private fun ComposeUiTest.top(name: String) = onNode(button(name)).fetchSemanticsNode().boundsInRoot.top

    @Test
    fun pinnedListsComeFirstAndATapOpensOne() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            val order = listOf("Weekly shop", "Jan's birthday party", "Pharmacy", "Christmas presents").map { top(it) }
            assertEquals(order.sorted(), order)
            onNode(hasText("4 lists · 23 to buy")).assertExists()
            onNode(button("Weekly shop") and hasText("5 of 12 bought")).assertExists()
            assertGone("Summer barbecue")

            tap("Pharmacy")
            assertEquals(listOf("open l1"), events)
        }

    @Test
    fun holdingAListOffersOnlyWhatTheMemberMayDo() =
        runComposeUiTest {
            // Tomek, with edit but no Parent: he deletes only his own list, and shares only his own private one.
            showLists(ShoppingStates.listsState(permissions = ShoppingStates.child))

            hold("Christmas presents")
            onNode(button("Rename")).assertExists()
            onNode(button("Pin")).assertExists()
            assertGone("Share with the family", "Delete the list")
            tap("Archive")
            assertEquals(listOf("archive l3"), events)

            hold("Jan's birthday party")
            onNode(button("Unpin")).assertExists()
            onNode(button("Delete the list")).assertExists()
        }

    @Test
    fun aViewOnlyMemberFindsAndPinsButMakesNoList() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState(permissions = ShoppingStates.viewer))
            onNode(iconButton("New list")).assertDoesNotExist()
            onNode(hasSetTextAction() and hasContentDescription("Find a list")).assertExists()

            hold("Weekly shop")
            onNode(button("Unpin")).assertExists()
            assertGone("Rename", "Archive", "Delete the list")
        }

    @Test
    fun offlineTheChangesAreAwayAndItSaysWhy() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState(offline = true, fromOfflineCopy = true))
            onNode(hasText("Offline")).assertExists()
            onNode(iconButton("New list")).assertDoesNotExist()

            hold("Weekly shop")
            onNode(hasText("You're offline. Changes to lists need a connection.")).assertExists()
            onNode(button("Shop")).assertExists()
            assertGone("Rename", "Unpin", "Archive", "Delete the list")
        }

    @Test
    fun typingFindsAListOrAddsOne() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            onNode(hasSetTextAction()).performTextInput("part")
            waitFor(button("Add “part” as a list"))
            onNode(button("Jan's birthday party")).assertExists()
            assertGone("Pharmacy")

            tap("Add “part” as a list")
            assertEquals(listOf("create part private=false"), events)
        }

    @Test
    fun aPrivateListIsMadeFromTheForm() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            onNode(iconButton("New list")).performClick()
            waitFor(button("Make the list"))
            onNode(hasSetTextAction()).performTextInput("Party")
            onNode(hasText("Only me") and hasRole(Role.RadioButton)).performClick()
            tap("Make the list")

            assertEquals(listOf("create Party private=true"), events)
        }

    @Test
    fun theOptionsShowTheArchivedListsAndTheChipGoesBack() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            onNode(iconButton("More options")).performClick()
            waitFor(hasText("Category order"))
            onNode(hasText("Archived")).performClick()
            waitFor(button("Summer barbecue"))
            onNode(hasText("2 archived lists")).assertExists()
            assertGone("Weekly shop")

            onNode(iconButton("Remove the filter Archived")).performClick()
            waitFor(button("Weekly shop"))
        }

    @Test
    fun aSectionFoldsAfterFiveLists() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState(lists = List(7) { ShoppingStates.list("n$it", "List $it") }))
            onNode(button("List 4")).assertExists()
            assertGone("List 5")

            tap("2 more in Other lists")

            onNode(button("List 5")).assertExists()
        }
}
