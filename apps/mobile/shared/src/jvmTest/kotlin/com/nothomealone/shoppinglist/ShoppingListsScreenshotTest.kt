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
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.MainTabs
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.ShoppingListsActions
import com.nothomealone.shoppinglist.ui.ShoppingListsContent
import com.nothomealone.shoppinglist.ui.ShoppingListsUiState
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.WithFontScale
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
 * The lists in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/6.1-<name>-<light|dark>.png`:
 * [ShoppingListsContent] with a fixed state, over the shell's tabs.
 */
@OptIn(ExperimentalTestApi::class)
class ShoppingListsScreenshotTest {
    private class Scene(
        val uiState: ShoppingListsUiState = ShoppingStates.listsState(),
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val tabs =
        MainTabs(
            tabs =
                listOf(
                    DockTab("Today", Res.drawable.ic_house, selected = false) {},
                    DockTab("Shopping", Res.drawable.ic_shopping_cart, selected = true) {},
                    DockTab("Calendar", Res.drawable.ic_calendar, selected = false) {},
                    DockTab("Chat", Res.drawable.ic_message_circle, selected = false) {},
                    DockTab("More", Res.drawable.ic_layout_grid, selected = false) {},
                ),
            more = null,
        )

    private val manyLists =
        listOf(
            ShoppingStates.list("p1", "Big Christmas dinner and New Year", open = 64, bought = 38, pinned = true),
            ShoppingStates.list("p2", "Weekly shop", open = 7, bought = 5, pinned = true),
            ShoppingStates.list("p3", "Things for the new flat", open = 128, bought = 12, pinned = true),
            ShoppingStates.list("o1", "Summer camp", bought = 18),
            ShoppingStates.list("o2", "Pharmacy", open = 3),
        ) + List(26) { ShoppingStates.list("m$it", "Garden ${it + 1}", open = it) }

    private val scenes: Map<String, Scene> =
        mapOf(
            "lists" to Scene(),
            "lists-text-200" to Scene(fontScale = 2f),
            "lists-busy" to Scene(ShoppingStates.listsState(lists = manyLists)),
            "lists-empty" to Scene(ShoppingStates.listsState(lists = emptyList())),
            "lists-offline" to
                Scene(ShoppingStates.listsState(offline = true, fromOfflineCopy = true).copy(outbox = OutboxStatus(waiting = 3))),
            "lists-found" to
                Scene {
                    onNode(hasSetTextAction()).performTextInput("part")
                    waitFor(hasText("Add “part” as a list"))
                },
            "lists-new" to
                Scene {
                    onNode(hasContentDescription("New list")).performClick()
                    waitFor(hasText("Make the list"))
                    onNode(hasSetTextAction()).performTextInput("Camping")
                },
            "lists-archived" to
                Scene {
                    onNode(hasContentDescription("More options")).performClick()
                    waitFor(hasText("Category order"))
                    onNode(hasText("Archived")).performClick()
                    waitFor(hasText("Summer barbecue"))
                },
            "list-options" to
                Scene {
                    onNode(hasText("Christmas presents") and hasRole(Role.Button)).performTouchInput { longClick() }
                    waitFor(hasText("Christmas presents") and isHeading())
                },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/6.1-$key-${mode.name.lowercase()}.png"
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
        setContent {
            NhaTheme(mode) {
                WithFontScale(scene.fontScale) {
                    CompositionLocalProvider(LocalMainTabs provides tabs) {
                        ShoppingListsContent(
                            uiState = scene.uiState,
                            actions = ShoppingListsActions(),
                            snackbar = rememberSnackbarHostState(),
                        )
                    }
                }
            }
        }
        waitForIdle()
        scene.act(this)
        waitForIdle()
        onRoot().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
