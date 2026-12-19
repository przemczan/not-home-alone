package com.nothomealone.shoppinglist

import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.ShoppingModeContent
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.shoppinglist.ui.ShoppingNotices
import com.nothomealone.shoppinglist.ui.rememberListItemActions
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flowOf
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * One list (design 6.2, 6.4, 6.5, 6.7; its archived and view-only states, its open Bought group and its
 * overflow as in docs/shopping-list/decisions/0005, with and without Send to chat) and its shopping mode (6.6) in light and dark, on a 360 × 780 dp
 * phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ShoppingListContent] or
 * [ShoppingModeContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenshotTest {
    private class Scene(
        val uiState: ShoppingListUiState,
        /** A snackbar on screen, its clock held so it stays. */
        val notice: ShoppingNotice? = null,
        /** Shown in shopping mode rather than as the list. */
        val shoppingMode: Boolean = false,
        /** Chat on, offering Send to chat on the list. */
        val sendToChat: Boolean = false,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val openMenu: ComposeUiTest.() -> Unit = {
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitFor(hasText("Category order"))
    }

    private val bought = setOf("i8", "i9", "i10")

    private val batteries = ShoppingStates.item("i11", "Batteries", Category.Household, 4.0, ItemUnit.Pieces, note = "AA", addedBy = "m2")

    /** Weekly shop as on design 6.6: Batteries, which Tomek added since shopping mode opened, stands out. */
    private val inTheShop =
        ShoppingStates.items.filter { it.item.id in setOf("i1", "i2", "i6") } +
            listOf(
                ShoppingStates.item("i5", "Butter", Category.Dairy, unit = ItemUnit.Pack),
                batteries,
                ShoppingStates.item("i3", "Milk", Category.Dairy, quantity = 2.0, unit = ItemUnit.Litres, bought = true),
                ShoppingStates.item("i4", "Eggs", Category.Dairy, quantity = 10.0, unit = ItemUnit.Pieces, bought = true),
            )

    /** Weekly shop as on design 6.7: Butter changed, Batteries added and Bananas ticked with no signal. */
    private val offline =
        listOf(
            ShoppingStates.item("i5", "Butter", Category.Dairy, quantity = 2.0, unit = ItemUnit.Pack, waiting = true),
            batteries.copy(item = batteries.item.copy(addedBy = "m1"), waiting = true),
            ShoppingStates.item("i2", "Bananas", Category.Produce, quantity = 6.0, unit = ItemUnit.Pieces, bought = true, waiting = true),
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            // Fewer items to buy, so the open Bought group shows under them.
            "6.2-one-list" to
                Scene(ShoppingStates.listState(items = ShoppingStates.items.filterNot { it.item.id in setOf("i2", "i6", "i7") })),
            // Scrolled to the end: Clear bought items is the open Bought group's last row.
            "6.2-bought-open" to
                Scene(ShoppingStates.listState(boughtOpen = true)) {
                    onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Clear bought items") and hasRole(Role.Button))
                },
            "6.2-list-menu" to Scene(ShoppingStates.listState(boughtOpen = false), act = openMenu),
            "6.2-list-menu-send-to-chat" to Scene(ShoppingStates.listState(boughtOpen = false), sendToChat = true, act = openMenu),
            "6.2-archived" to Scene(ShoppingStates.listState(archived = true, boughtOpen = false)),
            "6.2-view-only" to Scene(ShoppingStates.listState(permissions = ShoppingStates.viewer, boughtOpen = false)),
            "6.4-item-sheet" to
                Scene(ShoppingStates.listState(boughtOpen = false)) {
                    onNode(hasText("Milk") and hasRole(Role.Button)).performClick()
                    waitFor(hasText("Save the item"))
                },
            "6.5-bought-cleared" to
                Scene(ShoppingStates.listState(clearedItemIds = bought), notice = ShoppingNotice.BoughtCleared(bought)),
            "6.6-shopping-mode" to
                Scene(
                    ShoppingStates.listState(items = inTheShop, seenItemIds = inTheShop.map { it.item.id }.toSet() - batteries.item.id),
                    shoppingMode = true,
                ),
            "6.7-offline" to
                Scene(
                    ShoppingStates.listState(items = offline, offline = true, fromOfflineCopy = true, outbox = OutboxStatus(waiting = 3)),
                ),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        if (scene.notice != null) mainClock.autoAdvance = false
                        setContent {
                            NhaTheme(mode) {
                                val snackbar = rememberSnackbarHostState()
                                ShoppingNotices(notices = scene.notice?.let { flowOf(it) } ?: emptyFlow(), snackbar = snackbar)
                                if (scene.shoppingMode) {
                                    ShoppingModeContent(uiState = scene.uiState, actions = ShoppingListActions(), snackbar = snackbar)
                                } else {
                                    val list =
                                        scene.uiState.data
                                            ?.shown
                                            ?.list
                                    val itemActions =
                                        if (scene.sendToChat && list != null) {
                                            rememberListItemActions(list, NoNavigation, snackbar, remember { fakeItemActionRouter() })
                                        } else {
                                            null
                                        }
                                    ShoppingListContent(
                                        uiState = scene.uiState,
                                        actions = ShoppingListActions(),
                                        snackbar = snackbar,
                                        itemActions = itemActions,
                                    )
                                }
                            }
                        }
                        if (scene.notice != null) {
                            mainClock.advanceTimeBy(SNACKBAR_SHOWN_MILLIS)
                        } else {
                            waitForIdle()
                        }
                        scene.act(this)
                        waitForIdle()
                        // A sheet is a popup, a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780

        /** Long enough for the snackbar to have come in, well within its six seconds. */
        const val SNACKBAR_SHOWN_MILLIS = 1_000L
    }
}
