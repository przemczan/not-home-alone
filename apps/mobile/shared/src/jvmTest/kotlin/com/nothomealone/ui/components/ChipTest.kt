package com.nothomealone.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class ChipTest {
    private fun chip(label: String) = hasText(label) and hasRole(Role.Checkbox)

    @Test
    fun tappingTogglesIt() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent {
                NhaTheme {
                    var selected by remember { mutableStateOf(false) }
                    Chip(text = "Dairy", selected = selected, onSelectedChange = {
                        changes += it
                        selected = it
                    })
                }
            }

            onNode(chip("Dairy")).assertIsEnabled().assertIsOff().performClick()
            onNode(chip("Dairy")).assertIsOn().performClick()
            onNode(chip("Dairy")).assertIsOff()
            assertEquals(listOf(true, false), changes)
        }

    @Test
    fun disabledIsAnnouncedAndDoesNotToggle() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent { NhaTheme { Chip(text = "Fruit", selected = false, onSelectedChange = { changes += it }, enabled = false) } }

            onNode(chip("Fruit")).assertIsNotEnabled().performClick()

            onNode(chip("Fruit")).assertIsOff()
            assertEquals(emptyList(), changes)
        }

    @Test
    fun aShortChipHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { Chip(text = "A", selected = false, onSelectedChange = {}) } }

            onNode(chip("A")).assertMinimumTouchTarget()
        }
}
