package com.nothomealone.shoppinglist

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.ui.CategoryOrderActions
import com.nothomealone.shoppinglist.ui.CategoryOrderContent
import com.nothomealone.shoppinglist.ui.CategoryOrderUiState
import com.nothomealone.shoppinglist.ui.ShoppingHistoryActions
import com.nothomealone.shoppinglist.ui.ShoppingHistoryContent
import com.nothomealone.shoppinglist.ui.ShoppingHistoryUiState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * History and favourites, and the category order, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, each with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class HistoryAndOrderScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun history(
        uiState: ShoppingHistoryUiState,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        ShoppingHistoryContent(uiState, ShoppingHistoryActions(), rememberSnackbarHostState(), now = { LOADED_AT })
    }

    private fun order(
        uiState: CategoryOrderUiState,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) { CategoryOrderContent(uiState, CategoryOrderActions(), rememberSnackbarHostState()) }

    /** Opens the row [name], whose panel then says [shown]. */
    private fun opening(
        name: String,
        shown: String,
    ): ComposeUiTest.() -> Unit =
        {
            onNode(hasText(name) and hasRole(Role.Button)).performClick()
            waitFor(hasText(shown, substring = true))
        }

    private val manySuggestions =
        ShoppingStates.suggestions +
            List(30) { ShoppingStates.suggestions[2].copy(name = "Tea ${it + 1}", historyId = "t$it", timesBought = it + 2) }

    private val scenes: Map<String, Scene> =
        mapOf(
            "6.4-history" to history(ShoppingStates.historyState()),
            "6.4-history-text-200" to history(ShoppingStates.historyState(), fontScale = 2f),
            "6.4-history-busy" to history(ShoppingStates.historyState(suggestions = manySuggestions)),
            "6.4-history-empty" to history(ShoppingStates.historyState(suggestions = emptyList())),
            "6.4-history-could-not-load" to
                history(ShoppingStates.historyState().copy(suggestions = LoadState.Error(IOException("No route")))),
            "6.4-history-item" to history(ShoppingStates.historyState(), act = opening("Milk", "Which list")),
            "6.4-history-item-text-200" to history(ShoppingStates.historyState(), fontScale = 2f, act = opening("Milk", "Which list")),
            "6.4-history-item-offline" to
                history(ShoppingStates.historyState(offline = true), act = opening("Milk", "need a connection")),
            "6.5-category-order" to order(ShoppingStates.orderState()),
            "6.5-category-order-text-200" to order(ShoppingStates.orderState(), fontScale = 2f),
            "6.5-category-order-move" to order(ShoppingStates.orderState(), act = opening("Bakery", "Move up")),
            "6.5-category-order-view-only" to
                order(ShoppingStates.orderState(permissions = ShoppingStates.viewer), act = opening("Bakery", "not change it")),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        onRoot().captureRoboImage(path)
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
    }
}
