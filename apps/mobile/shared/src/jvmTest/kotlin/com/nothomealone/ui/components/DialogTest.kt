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
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class DialogTest {
    private val picks = mutableListOf<String>()

    private fun ComposeUiTest.showDialog() {
        setContent {
            NhaTheme {
                var visible by remember { mutableStateOf(true) }
                Dialog(
                    visible = visible,
                    title = "Delete this list?",
                    text = "Weekly shop and its 7 items will be deleted for everyone.",
                    confirm =
                        DialogAction("Delete") {
                            picks += "Delete"
                            visible = false
                        },
                    dismiss =
                        DialogAction("Cancel") {
                            picks += "Cancel"
                            visible = false
                        },
                    destructive = true,
                )
            }
        }
        waitForIdle()
    }

    private val delete = hasText("Delete") and hasRole(Role.Button)
    private val cancel = hasText("Cancel") and hasRole(Role.Button)

    @Test
    fun theConfirmButtonFiresAndClosesIt() =
        runComposeUiTest {
            showDialog()
            onNode(hasText("Delete this list?")).assertIsDisplayed()

            onNode(delete).performClick()
            waitForIdle()

            assertEquals(listOf("Delete"), picks)
            onNode(hasText("Delete this list?")).assertDoesNotExist()
        }

    @Test
    fun theDismissButtonFires() =
        runComposeUiTest {
            showDialog()

            onNode(cancel).performClick()
            waitForIdle()

            assertEquals(listOf("Cancel"), picks)
            onNode(hasText("Delete this list?")).assertDoesNotExist()
        }

    @Test
    fun backIsTheDismissButton() =
        runComposeUiTest {
            showDialog()

            onNode(cancel).performKeyInput { pressKey(Key.Escape) }
            waitForIdle()

            assertEquals(listOf("Cancel"), picks)
            onNode(hasText("Delete this list?")).assertDoesNotExist()
        }

    @Test
    fun theButtonsAreLabelledAndLargeEnough() =
        runComposeUiTest {
            showDialog()

            onNode(delete).assertIsDisplayed().assertMinimumTouchTarget()
            onNode(cancel).assertIsDisplayed().assertMinimumTouchTarget()
        }
}
