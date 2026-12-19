package com.nothomealone.shoppinglist

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.links.StoredLink
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.ui.ListActions
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.QUICK_ADD_SUGGESTIONS_TAG
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.rememberListItemActions
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** One list's own behaviour (design 6.2–6.5), on [ShoppingListContent] with a fixed state. */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenTest {
    private val events = mutableListOf<String>()
    private val quickAdd = hasSetTextAction() and hasContentDescription("Add an item")

    private val sendToChat = FakeSendToChat()

    private fun ComposeUiTest.showList(
        uiState: ShoppingListUiState,
        chatOn: Boolean = true,
        network: FakeNetworkMonitor = FakeNetworkMonitor(),
    ) {
        val router = fakeItemActionRouter(sendToChat, chatOn, network)
        setContent {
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
                            onClearBought = { events += "clear" },
                            onDismissDropped = { events += "dismiss dropped" },
                            onOpenCategoryOrder = { events += "category order" },
                            onOpenHistory = { events += "history" },
                            list =
                                ListActions(
                                    onArchive = { events += "archive ${it.id}" },
                                    onRestore = { events += "restore ${it.id}" },
                                ),
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun checkbox(name: String) = hasContentDescription(name) and hasRole(Role.Checkbox)

    private fun row(name: String) = hasText(name) and hasRole(Role.Button)

    private val clearBoughtButton = hasText("Clear bought items") and hasRole(Role.Button)

    private val archivedNotice = hasText("This list is archived.")

    private val restore = hasText("Restore") and hasRole(Role.Button)

    private fun ComposeUiTest.openMenu() {
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitFor(hasText("Category order"))
    }

    /** "Clear bought items", under the items, scrolled to. */
    private fun ComposeUiTest.clearBought(): SemanticsNodeInteraction {
        onNode(hasScrollToIndexAction()).performScrollToNode(clearBoughtButton)
        return onNode(clearBoughtButton)
    }

    private val sendToChatItem = hasText("Send to chat") and hasRole(Role.Button)

    @Test
    fun theMenuOffersSendToChatWhichOpensOnTheList() =
        runComposeUiTest {
            showList(ShoppingStates.listState())
            openMenu()

            onNode(sendToChatItem).assertIsEnabled().performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.SHOPPING_LIST, "l2"), "Weekly shop")), sendToChat.openedOn)
        }

    @Test
    fun anArchivedListIsOfferedToChatToo() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true))
            openMenu()

            onNode(sendToChatItem).assertIsEnabled()
        }

    @Test
    fun aPrivateListIsNotOfferedToChat() =
        runComposeUiTest {
            showList(ShoppingStates.listState(isPrivate = true))
            openMenu()

            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun whileChatIsOffNoListIsOfferedToIt() =
        runComposeUiTest {
            showList(ShoppingStates.listState(), chatOn = false)
            openMenu()

            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun offlineSendToChatIsOff() =
        runComposeUiTest {
            showList(ShoppingStates.listState(), network = FakeNetworkMonitor().apply { network.value = null })
            openMenu()

            onNode(sendToChatItem).assertIsNotEnabled()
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

    private val suggestionsShown = hasTestTag(QUICK_ADD_SUGGESTIONS_TAG)

    @Test
    fun theFavouritesDropDownOverTheListWithoutMovingIt() =
        runComposeUiTest {
            showList(ShoppingStates.listState())
            val tomatoesTop = onNode(row("Tomatoes")).fetchSemanticsNode().boundsInRoot.top

            onNode(quickAdd).performClick()
            waitFor(suggestionsShown)

            onNode(hasAnyAncestor(suggestionsShown) and hasText("Milk") and hasRole(Role.Button)).assertExists()
            onNode(hasAnyAncestor(suggestionsShown) and hasText("Coffee") and hasRole(Role.Button)).assertExists()
            assertEquals(tomatoesTop, onNode(row("Tomatoes")).fetchSemanticsNode().boundsInRoot.top)
        }

    @Test
    fun atMostFiveFavouritesAreSuggested() =
        runComposeUiTest {
            val favourites = (1..8).map { Suggestion("Favourite $it", null, "f$it", Category.Other, null, null, 0, null) }
            showList(ShoppingStates.listState().copy(suggestions = favourites))

            onNode(quickAdd).performClick()
            waitFor(suggestionsShown)

            onAllNodes(hasAnyAncestor(suggestionsShown) and hasRole(Role.Button)).assertCountEquals(5)
            onNode(hasText("Favourite 6")).assertDoesNotExist()
        }

    @Test
    fun aTapOutsideHidesTheSuggestionsUntilQuickAddIsTappedOrTheTextChanges() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            onNode(quickAdd).performClick()
            waitFor(suggestionsShown)
            onNode(hasText("7 items to buy")).performClick()
            waitForIdle()

            onNode(suggestionsShown).assertDoesNotExist()
            onNode(quickAdd).assertIsFocused()
            onNode(quickAdd).performClick()
            waitFor(suggestionsShown)

            onNode(hasText("7 items to buy")).performClick()
            waitForIdle()
            onNode(suggestionsShown).assertDoesNotExist()
            onNode(quickAdd).performTextInput("mil")
            waitFor(suggestionsShown)
        }

    @Test
    fun anItemWhoseTickIsBeingSavedShowsASpinnerInPlaceOfItsCheckbox() =
        runComposeUiTest {
            val items = ShoppingStates.items.map { if (it.item.name == "Milk") it.copy(saving = true) else it }
            showList(ShoppingStates.listState(items = items))

            onNode(hasContentDescription("Saving Milk…")).assertExists()
            onNode(checkbox("Milk")).assertDoesNotExist()
            onNode(row("Milk") and hasText("Waiting to be sent")).assertDoesNotExist()
        }

    @Test
    fun aViewOnlyMemberSeesTheItemsReadOnly() =
        runComposeUiTest {
            showList(ShoppingStates.listState(permissions = ShoppingStates.viewer))

            onNode(quickAdd).assertDoesNotExist()
            onNode(checkbox("Milk")).assertIsNotEnabled()
            onNode(hasText("7 items to buy · View only")).assertExists()
            onNode(archivedNotice).assertDoesNotExist()
            onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Apples") and hasRole(Role.Button))
            onNode(checkbox("Apples")).assertIsNotEnabled()
            onNode(clearBoughtButton).assertDoesNotExist()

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

            waitFor(hasText("You're offline · 3 changes to send"))
            uiState = ShoppingStates.listState(outbox = OutboxStatus(waiting = 3, sending = OutboxSending.Sending(3)))
            waitFor(hasText("Sending 3 changes…"))
            onNode(hasText("You're offline", substring = true)).assertDoesNotExist()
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

    @Test
    fun clearBoughtIsTheLastRowOfTheOpenBoughtGroup() =
        runComposeUiTest {
            showList(ShoppingStates.listState(boughtOpen = true))

            val clear = clearBought().fetchSemanticsNode().boundsInRoot
            val lastBought = onNode(row("Apples")).fetchSemanticsNode().boundsInRoot
            assertTrue(clear.top >= lastBought.bottom, "Clear bought items comes after the last bought item")
            onNode(hasText("7 items to buy")).assertExists()
        }

    @Test
    fun theClosedBoughtGroupHidesItsRowsAndClearBought() =
        runComposeUiTest {
            showList(ShoppingStates.listState(boughtOpen = false))

            onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Bought") and hasRole(Role.Button))
            onNode(row("Apples")).assertDoesNotExist()
            onNode(clearBoughtButton).assertDoesNotExist()
        }

    @Test
    fun anArchivedListSaysSoAndAnEditorCanRestoreIt() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true))

            onNode(archivedNotice).assertExists()
            onNode(hasText("7 items to buy")).assertExists()
            onNode(quickAdd).assertDoesNotExist()
            onNode(checkbox("Milk")).assertIsNotEnabled()
            onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Apples") and hasRole(Role.Button))
            onNode(clearBoughtButton).assertDoesNotExist()

            onNode(restore).performClick()
            assertEquals(listOf("restore l2"), events)
        }

    @Test
    fun anArchivedListsRestoreNeedsAConnection() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true, offline = true))

            onNode(archivedNotice).assertExists()
            onNode(restore).assertIsNotEnabled()
        }

    @Test
    fun aViewOnlyMemberSeesAnArchivedListWithoutRestore() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true, permissions = ShoppingStates.viewer))

            onNode(archivedNotice).assertExists()
            onNode(restore).assertDoesNotExist()
            onNode(hasText("7 items to buy · View only")).assertExists()
            onNode(quickAdd).assertDoesNotExist()
            onNode(checkbox("Milk")).assertIsNotEnabled()
        }

    @Test
    fun theOverflowLinksToCategoryOrderAndHistory() =
        runComposeUiTest {
            showList(ShoppingStates.listState())

            openMenu()
            onNode(hasText("Rename the list") and hasRole(Role.Button)).assertExists()
            onNode(hasText("History and favourites") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Category order") and hasRole(Role.Button)).performClick()
            waitForIdle()
            openMenu()
            onNode(hasText("History and favourites") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("category order", "history"), events)
        }

    @Test
    fun theOverflowOfAnArchivedListOffersRestoreAndTheLinksOnly() =
        runComposeUiTest {
            showList(ShoppingStates.listState(archived = true))

            openMenu()
            onNode(hasText("History and favourites") and hasRole(Role.Button)).assertExists()
            onAllNodes(restore).assertCountEquals(2)
            onNode(hasText("Delete the list") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Rename the list")).assertDoesNotExist()
            onNode(hasText("Unpin")).assertDoesNotExist()
            onNode(hasText("Pin")).assertDoesNotExist()
            onNode(hasText("Archive") and hasRole(Role.Button)).assertDoesNotExist()
        }

    @Test
    fun aViewOnlyMembersOverflowHasPinAndTheLinksOnly() =
        runComposeUiTest {
            showList(ShoppingStates.listState(permissions = ShoppingStates.viewer))

            openMenu()
            onNode(hasText("Unpin") and hasRole(Role.Button)).assertExists()
            onNode(hasText("History and favourites") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Rename the list")).assertDoesNotExist()
            onNode(hasText("Archive") and hasRole(Role.Button)).assertDoesNotExist()
            onNode(hasText("Delete the list")).assertDoesNotExist()
        }
}
