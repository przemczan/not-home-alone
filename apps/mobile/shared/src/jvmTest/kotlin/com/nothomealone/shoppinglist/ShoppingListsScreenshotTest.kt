package com.nothomealone.shoppinglist

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shoppinglist.ui.ShoppingListsActions
import com.nothomealone.shoppinglist.ui.ShoppingListsContent
import com.nothomealone.shoppinglist.ui.ShoppingListsUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The lists (design 6.1) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ShoppingListsContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ShoppingListsScreenshotTest {
    private class Scene(
        val uiState: ShoppingListsUiState,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val scenes: Map<String, Scene> =
        mapOf(
            "6.1-lists" to Scene(ShoppingStates.listsState()),
            "6.1-list-actions" to
                Scene(ShoppingStates.listsState()) {
                    onNode(hasText("Weekly shop") and hasRole(Role.Button)).performTouchInput { longClick() }
                    waitFor(hasText("Weekly shop") and isHeading())
                },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                CompositionLocalProvider(LocalShellChrome provides ShoppingStates.chrome) {
                                    ShoppingListsContent(
                                        uiState = scene.uiState,
                                        actions = ShoppingListsActions(),
                                        snackbar = rememberSnackbarHostState(),
                                    )
                                }
                            }
                        }
                        waitForIdle()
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
    }
}
