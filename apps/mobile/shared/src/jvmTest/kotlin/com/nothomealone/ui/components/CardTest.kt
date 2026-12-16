package com.nothomealone.ui.components

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

// A Card has no disabled state: a card that can't be opened is drawn without onClick.
@OptIn(ExperimentalTestApi::class)
class CardTest {
    @Test
    fun withOnClickTheWholeCardIsOneButton() =
        runComposeUiTest {
            var clicks = 0
            setContent { NhaTheme { Card(onClick = { clicks++ }) { Text("Weekly shop") } } }

            onNode(hasText("Weekly shop") and hasRole(Role.Button)).assertIsEnabled().performClick()

            assertEquals(1, clicks)
        }

    @Test
    fun withoutOnClickItIsNotAButton() =
        runComposeUiTest {
            setContent { NhaTheme { Card { Text("Weekly shop") } } }

            onNodeWithText("Weekly shop").assertExists()
            onNode(hasRole(Role.Button)).assertDoesNotExist()
            onNode(hasClickAction()).assertDoesNotExist()
        }

    @Test
    fun aTappableCardWithSmallContentHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { Card(onClick = {}) { Text("A") } } }

            onNode(hasText("A") and hasRole(Role.Button)).assertMinimumTouchTarget()
        }
}
