package com.nothomealone.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class MenuTest {
    private val picks = mutableListOf<String>()
    private var expanded = false

    private fun ComposeUiTest.showMenu() {
        setContent {
            NhaTheme {
                var open by remember { mutableStateOf(false) }
                expanded = open
                OverflowMenu(expanded = open, onExpandedChange = { open = it }) {
                    MenuItem("Rename", onClick = { picks += "Rename" }, icon = Res.drawable.ic_pencil)
                    MenuItem("Delete", onClick = { picks += "Delete" }, icon = Res.drawable.ic_trash_2, destructive = true)
                }
            }
        }
        onNode(hasContentDescription("More options") and hasRole(Role.Button)).performClick()
        waitForIdle()
    }

    private val rename = hasText("Rename") and hasRole(Role.Button)

    @Test
    fun theOverflowButtonOpensIt() =
        runComposeUiTest {
            showMenu()

            onNode(rename).assertIsDisplayed()
            onNode(hasText("Delete") and hasRole(Role.Button)).assertIsDisplayed()
            assertEquals(true, expanded)
        }

    @Test
    fun pickingAnItemFiresItAndClosesTheMenu() =
        runComposeUiTest {
            showMenu()

            onNode(rename).performClick()
            waitForIdle()

            assertEquals(listOf("Rename"), picks)
            assertEquals(false, expanded)
            onNode(rename).assertDoesNotExist()
        }

    @Test
    fun escapeClosesIt() =
        runComposeUiTest {
            showMenu()

            onNode(rename).performKeyInput { pressKey(Key.Escape) }
            waitForIdle()

            assertEquals(false, expanded)
            assertEquals(emptyList(), picks)
            onNode(rename).assertDoesNotExist()
        }

    @Test
    fun itemsAreLargeEnough() =
        runComposeUiTest {
            showMenu()

            onNode(rename).assertMinimumTouchTarget()
            onNode(hasText("Delete") and hasRole(Role.Button)).assertMinimumTouchTarget()
        }
}
