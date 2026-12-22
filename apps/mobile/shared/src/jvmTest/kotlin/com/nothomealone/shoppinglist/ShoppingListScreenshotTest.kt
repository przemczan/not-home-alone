package com.nothomealone.shoppinglist

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_clear_bought_cleared
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.ui.NoticeText
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.ShoppingModeContent
import com.nothomealone.shoppinglist.ui.ShoppingNotice
import com.nothomealone.shoppinglist.ui.ShoppingNotices
import com.nothomealone.ui.components.WithFontScale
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
 * One list and its shopping mode in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/6.2-<name>-<light|dark>.png`: [ShoppingListContent] or [ShoppingModeContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenshotTest {
    private class Scene(
        val uiState: ShoppingListUiState = ShoppingStates.listState(),
        val fontScale: Float = 1f,
        /** A snackbar on screen, its clock held so it stays. */
        val notice: ShoppingNotice? = null,
        /** Shown in shopping mode rather than as the list. */
        val shoppingMode: Boolean = false,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private val openMilk: ComposeUiTest.() -> Unit = {
        onNode(button("Milk")).performClick()
        waitFor(hasText("Category"))
    }

    private val cleared = ShoppingNotice.Done(NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, 3), onUndo = {})

    private val batteries = ShoppingStates.item("i11", "Batteries", Category.Household, 4.0, ItemUnit.Pieces, note = "AA", addedBy = "m2")

    private val lemons = ShoppingStates.item("i12", "Lemons", Category.Produce, 3.0, ItemUnit.Pieces, addedBy = "m2")

    /** Milk and Eggs ticked in this visit, and Lemons, which Tomek added since shopping mode opened. */
    private val inTheShop =
        listOf(
            lemons,
            ShoppingStates.items[0],
            ShoppingStates.items[1],
            ShoppingStates.item("i3", "Milk", Category.Dairy, quantity = 2.0, unit = ItemUnit.Litres, bought = true),
            ShoppingStates.item("i4", "Eggs", Category.Dairy, quantity = 10.0, unit = ItemUnit.Pieces, bought = true),
            ShoppingStates.item("i5", "Butter", Category.Dairy, unit = ItemUnit.Pack),
            ShoppingStates.items[5],
        )

    private val shopping =
        ShoppingStates.listState(
            items = inTheShop,
            tickedItemIds = setOf("i3", "i4"),
            seenItemIds = inTheShop.map { it.item.id }.toSet() - lemons.item.id,
        )

    /** Butter changed, Batteries added and Bananas ticked with no signal. */
    private val offline =
        listOf(
            ShoppingStates.item("i5", "Butter", Category.Dairy, quantity = 2.0, unit = ItemUnit.Pack, waiting = true),
            batteries.copy(item = batteries.item.copy(addedBy = "m1"), waiting = true),
            ShoppingStates.item("i2", "Bananas", Category.Produce, quantity = 6.0, unit = ItemUnit.Pieces, bought = true, waiting = true),
        )

    private val manyItems =
        Category.entries.flatMap { category -> List(8) { ShoppingStates.item("${category.key}$it", "Something ${it + 1}", category) } }

    private val scenes: Map<String, Scene> =
        mapOf(
            "one-list" to Scene(),
            "one-list-text-200" to Scene(fontScale = 2f),
            "one-list-busy" to Scene(ShoppingStates.listState(items = manyItems)),
            "one-list-empty" to Scene(ShoppingStates.listState(items = emptyList())),
            "one-list-archived" to Scene(ShoppingStates.listState(archived = true)),
            "one-list-view-only" to Scene(ShoppingStates.listState(permissions = ShoppingStates.viewer)),
            "one-list-offline" to
                Scene(
                    ShoppingStates.listState(items = offline, offline = true, fromOfflineCopy = true, outbox = OutboxStatus(waiting = 3)),
                ),
            "one-list-cleared" to
                Scene(ShoppingStates.listState(removedItemIds = setOf("i8", "i9", "i10")), notice = cleared),
            "one-list-found" to
                Scene {
                    onNode(hasSetTextAction()).performTextInput("b")
                    waitFor(hasText("Add “b”"))
                },
            "item" to Scene(act = openMilk),
            "item-text-200" to Scene(fontScale = 2f, act = openMilk),
            "item-options" to
                Scene {
                    onNode(button("Milk")).performTouchInput { longClick() }
                    waitFor(hasText("Milk") and isHeading())
                },
            "shopping-mode" to Scene(shopping, shoppingMode = true),
            "shopping-mode-text-200" to Scene(shopping, fontScale = 2f, shoppingMode = true),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/6.2-$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        path: String,
    ) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
        if (scene.notice != null) mainClock.autoAdvance = false
        setContent {
            NhaTheme(mode) {
                WithFontScale(scene.fontScale) {
                    val snackbar = rememberSnackbarHostState()
                    ShoppingNotices(notices = scene.notice?.let { flowOf(it) } ?: emptyFlow(), snackbar = snackbar)
                    if (scene.shoppingMode) {
                        ShoppingModeContent(uiState = scene.uiState, actions = ShoppingListActions(), snackbar = snackbar)
                    } else {
                        ShoppingListContent(uiState = scene.uiState, actions = ShoppingListActions(), snackbar = snackbar)
                    }
                }
            }
        }
        if (scene.notice != null) mainClock.advanceTimeBy(SNACKBAR_SHOWN_MILLIS) else waitForIdle()
        scene.act(this)
        waitForIdle()
        onRoot().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780

        /** Long enough for the snackbar to have come in, well within its six seconds. */
        const val SNACKBAR_SHOWN_MILLIS = 1_000L
    }
}
