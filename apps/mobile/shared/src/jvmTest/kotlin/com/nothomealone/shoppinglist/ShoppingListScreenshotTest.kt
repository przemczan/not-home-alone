package com.nothomealone.shoppinglist

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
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
 * One list in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/6.2-<name>-<light|dark>.png`: [ShoppingListContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ShoppingListScreenshotTest {
    private class Scene(
        val uiState: ShoppingListUiState = ShoppingStates.listState(),
        val fontScale: Float = 1f,
        /** A snackbar on screen, its clock held so it stays. */
        val notice: ShoppingNotice? = null,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private val openMilk: ComposeUiTest.() -> Unit = {
        onNode(button("Milk")).performClick()
        waitFor(hasText("Category"))
    }

    private val selectBananas: ComposeUiTest.() -> Unit = {
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitFor(hasText("Select items"))
        onNode(button("Select items")).performScrollTo().performClick()
        waitFor(button("Select all"))
        onNode(button("Bananas")).performClick()
        waitForIdle()
    }

    private val cleared = ShoppingNotice.Done(NoticeText.Counted(Res.plurals.shopping_list_clear_bought_cleared, 3))

    private val batteries =
        ShoppingStates.item("i11", "Batteries", Category.Household, 4.0, ItemUnit.Pieces, note = "AA", waiting = true)

    /** Butter changed, Batteries added and Bananas ticked with no signal. */
    private val offline =
        listOf(
            ShoppingStates.item("i5", "Butter", Category.Dairy, quantity = 2.0, unit = ItemUnit.Pack, waiting = true),
            batteries,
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
            "one-list-selecting" to Scene(ShoppingStates.listState(permissions = ShoppingStates.child), act = selectBananas),
            "one-list-selecting-text-200" to
                Scene(ShoppingStates.listState(permissions = ShoppingStates.child), fontScale = 2f, act = selectBananas),
            "one-list-found" to
                Scene {
                    onNode(hasSetTextAction()).performTextInput("b")
                    waitFor(hasText("Add “b”"))
                },
            "item" to Scene(act = openMilk),
            "item-text-200" to Scene(fontScale = 2f, act = openMilk),
            "one-list-made-through" to Scene(ShoppingStates.listState(items = ShoppingStates.assistedItems)),
            "one-list-made-through-text-200" to Scene(ShoppingStates.listState(items = ShoppingStates.assistedItems), fontScale = 2f),
            "item-made-through" to Scene(ShoppingStates.listState(items = ShoppingStates.assistedItems), act = openMilk),
            "item-options" to
                Scene {
                    onNode(button("Milk")).performTouchInput { longClick() }
                    waitFor(hasText("Milk") and isHeading())
                },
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
                    ShoppingListContent(uiState = scene.uiState, actions = ShoppingListActions(), snackbar = snackbar)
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
