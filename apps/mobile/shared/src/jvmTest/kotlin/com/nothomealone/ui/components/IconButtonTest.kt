package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_send
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class IconButtonTest {
    @Test
    fun clickCallsOnClick() =
        runComposeUiTest {
            var clicks = 0
            setContent { NhaTheme { IconButton(Res.drawable.ic_arrow_left, contentDescription = "Back", onClick = { clicks++ }) } }

            onNode(hasContentDescription("Back") and hasRole(Role.Button)).assertIsEnabled().performClick()

            assertEquals(1, clicks)
        }

    @Test
    fun disabledIsAnnouncedAndIgnoresClicks() =
        runComposeUiTest {
            var clicks = 0
            setContent {
                NhaTheme {
                    IconButton(Res.drawable.ic_send, contentDescription = "Send", onClick = { clicks++ }, enabled = false, filled = true)
                }
            }

            onNode(hasContentDescription("Send") and hasRole(Role.Button)).assertIsNotEnabled().performClick()

            assertEquals(0, clicks)
        }

    @Test
    fun plainAndFilledHaveAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        IconButton(Res.drawable.ic_arrow_left, contentDescription = "Back", onClick = {})
                        IconButton(Res.drawable.ic_send, contentDescription = "Send", onClick = {}, filled = true)
                    }
                }
            }

            onNode(hasContentDescription("Back") and hasRole(Role.Button)).assertMinimumTouchTarget()
            onNode(hasContentDescription("Send") and hasRole(Role.Button)).assertMinimumTouchTarget()
        }
}
