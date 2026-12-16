package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

// A ListRow has no disabled state: a row that can't be opened is drawn without onClick.
@OptIn(ExperimentalTestApi::class)
class ListRowTest {
    @Test
    fun withOnClickTheRowIsOneButtonWithItsTexts() =
        runComposeUiTest {
            var clicks = 0
            setContent {
                NhaTheme {
                    ListRow(title = "Weekly shop", supportingText = "12 to buy", meta = "9:41", onClick = { clicks++ })
                }
            }

            onNode(hasText("Weekly shop") and hasText("12 to buy") and hasText("9:41") and hasRole(Role.Button))
                .assertIsEnabled()
                .performClick()

            assertEquals(1, clicks)
        }

    @Test
    fun withoutOnClickItIsOneItemButNotAButton() =
        runComposeUiTest {
            setContent { NhaTheme { ListRow(title = "Last synced", meta = "9:41") } }

            onNode(hasText("Last synced") and hasText("9:41")).assertExists()
            onNode(hasClickAction()).assertDoesNotExist()
        }

    @Test
    fun selectedIsAnnounced() =
        runComposeUiTest {
            setContent { NhaTheme { ListRow(title = "Kowalscy", selected = true, onClick = {}) } }

            onNode(hasText("Kowalscy") and hasRole(Role.Button)).assertIsSelected()
        }

    @Test
    fun aTappableRowHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        ListRow(title = "A", onClick = {})
                        ListRow(title = "B", supportingText = "C", onClick = {})
                    }
                }
            }

            onNode(hasText("A") and hasRole(Role.Button)).assertMinimumTouchTarget()
            onNode(hasText("B") and hasRole(Role.Button)).assertMinimumTouchTarget()
            onNodeWithText("C").assertExists()
        }
}
