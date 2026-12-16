package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class ButtonTest {
    @Test
    fun clickCallsOnClick() =
        runComposeUiTest {
            var clicks = 0
            setContent { NhaTheme { Button(text = "Save", onClick = { clicks++ }) } }

            onNode(hasText("Save") and hasRole(Role.Button)).assertIsEnabled().performClick()

            assertEquals(1, clicks)
        }

    @Test
    fun disabledIsAnnouncedAndIgnoresClicks() =
        runComposeUiTest {
            var clicks = 0
            setContent { NhaTheme { Button(text = "Send", onClick = { clicks++ }, enabled = false) } }

            onNode(hasText("Send") and hasRole(Role.Button)).assertIsNotEnabled().performClick()

            assertEquals(0, clicks)
        }

    @Test
    fun everyVariantHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        ButtonVariant.entries.forEach { variant ->
                            // A short label draws the narrowest button.
                            Button(text = label(variant), onClick = {}, variant = variant)
                        }
                    }
                }
            }

            ButtonVariant.entries.forEach { variant ->
                onNode(hasText(label(variant)) and hasRole(Role.Button)).assertMinimumTouchTarget()
            }
        }

    private fun label(variant: ButtonVariant): String = "${variant.name.first()}${variant.ordinal}"
}
