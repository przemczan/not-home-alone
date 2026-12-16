package com.nothomealone.shoppinglist

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasProgressBarRangeInfo
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shoppinglist.ui.ListActions
import com.nothomealone.shoppinglist.ui.ShoppingListsActions
import com.nothomealone.shoppinglist.ui.ShoppingListsContent
import com.nothomealone.shoppinglist.ui.ShoppingListsUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The lists screen's own behaviour (design 6.1), on [ShoppingListsContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingListsScreenTest {
    private val events = mutableListOf<String>()
    private val newList = hasContentDescription("New list") and hasRole(Role.Button)

    private fun ComposeUiTest.showLists(uiState: ShoppingListsUiState) {
        setContent {
            NhaTheme {
                CompositionLocalProvider(LocalShellChrome provides ShoppingStates.chrome) {
                    ShoppingListsContent(
                        uiState = uiState,
                        snackbar = rememberSnackbarHostState(),
                        actions =
                            ShoppingListsActions(
                                onOpenList = { events += "open $it" },
                                onCreate = { name, isPrivate -> events += "create $name private=$isPrivate" },
                                list = ListActions(onArchive = { events += "archive ${it.id}" }),
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.longPress(name: String) {
        onNode(hasText(name) and hasRole(Role.Button)).performTouchInput { longClick() }
        waitFor(hasText(name) and isHeading())
        waitForIdle()
    }

    private fun ComposeUiTest.top(name: String) = onNode(hasText(name) and hasRole(Role.Button)).fetchSemanticsNode().boundsInRoot.top

    @Test
    fun pinnedListsComeFirstEachWithItsBoughtBar() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            val order = listOf("Weekly shop", "Jan's birthday party", "Pharmacy", "Christmas presents").map { top(it) }
            assertEquals(order.sorted(), order)
            onNode(hasText("Summer barbecue")).assertDoesNotExist()
            onNode(hasText("7 items to buy · 5 bought")).assertExists()
            onNode(hasText("3 items to buy")).assertExists()
            onAllNodes(hasProgressBarRangeInfo(ProgressBarRangeInfo(5f / 12f, 0f..1f)), useUnmergedTree = true).assertCountEquals(1)

            onNode(hasText("Pharmacy") and hasRole(Role.Button)).performClick()
            assertEquals(listOf("open l1"), events)
        }

    @Test
    fun theLongPressSheetShowsOnlyWhatTheMemberMayDo() =
        runComposeUiTest {
            // Tomek, with edit but no Parent: he deletes only his own list, and shares only his own private one.
            showLists(ShoppingStates.listsState(permissions = ShoppingStates.child))

            longPress("Christmas presents")
            onNode(hasText("Rename the list")).assertExists()
            onNode(hasText("Pin")).assertExists()
            onNode(hasText("Archive")).assertExists()
            onNode(hasText("Share with the family")).assertDoesNotExist()
            onNode(hasText("Delete the list")).assertDoesNotExist()

            onNode(hasText("Archive")).performClick()
            waitForIdle()
            assertEquals(listOf("archive l3"), events)

            longPress("Jan's birthday party")
            onNode(hasText("Unpin")).assertExists()
            onNode(hasText("Delete the list")).assertExists()
        }

    @Test
    fun theOwnerSharesTheirPrivateList() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            longPress("Christmas presents")
            onNode(hasText("Share with the family")).performClick()

            waitFor(hasText("Share Christmas presents with the family?"))
        }

    @Test
    fun aViewOnlyMemberCanOnlyPin() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState(permissions = ShoppingStates.viewer))
            onNode(newList).assertDoesNotExist()

            longPress("Weekly shop")
            onNode(hasText("Unpin")).assertExists()
            listOf("Rename the list", "Share with the family", "Archive", "Delete the list").forEach {
                onNode(hasText(it)).assertDoesNotExist()
            }
        }

    @Test
    fun offlineTheListChangesAreOffAndSaySo() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState(fromOfflineCopy = true))

            onNode(newList).performClick()
            waitFor(hasText("Needs a connection"))
            onNode(hasText("Make the list")).assertDoesNotExist()

            longPress("Weekly shop")
            onNode(hasText("Archive") and hasRole(Role.Button)).assertIsNotEnabled()
            onNode(hasText("Unpin") and hasRole(Role.Button)).assertIsNotEnabled()
            assertTrue(onAllNodes(hasText("Needs a connection")).fetchSemanticsNodes().size > 1)
        }

    @Test
    fun aNewListIsMadeFromItsSheet() =
        runComposeUiTest {
            showLists(ShoppingStates.listsState())

            onNode(newList).performClick()
            waitFor(hasText("Make the list"))
            onNode(hasText("Make the list") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Give the list a name."))

            onNode(hasSetTextAction()).performTextInput("Party")
            onNode(hasText("Private list") and hasRole(Role.Switch)).performClick()
            onNode(hasText("Make the list") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("create Party private=true"), events)
        }
}
