package com.nothomealone.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class RadioGroupTest {
    private val options = listOf("Never", "Daily", "Weekly")

    private fun radio(label: String) = hasText(label) and hasRole(Role.RadioButton)

    @Test
    fun tappingAnItemSelectsIt() =
        runComposeUiTest {
            val changes = mutableListOf<String>()
            setContent {
                NhaTheme {
                    var value by remember { mutableStateOf("Weekly") }
                    RadioGroup(
                        value = value,
                        onValueChange = {
                            changes += it
                            value = it
                        },
                        options = options,
                        optionLabel = { it },
                        contentDescription = "Repeat",
                    )
                }
            }

            onNode(radio("Weekly")).assertIsEnabled().assertIsSelected()
            onNode(radio("Daily")).assertIsNotSelected().performClick()

            onNode(radio("Daily")).assertIsSelected()
            onNode(radio("Weekly")).assertIsNotSelected()
            onNode(radio("Never")).assertIsNotSelected()
            assertEquals(listOf("Daily"), changes)
        }

    @Test
    fun disabledIsAnnouncedAndDoesNotChange() =
        runComposeUiTest {
            val changes = mutableListOf<String>()
            setContent {
                NhaTheme {
                    RadioGroup(value = "Daily", onValueChange = { changes += it }, options = options, optionLabel = { it }, enabled = false)
                }
            }

            options.forEach { onNode(radio(it)).assertIsNotEnabled() }
            onNode(radio("Never")).performClick()

            onNode(radio("Daily")).assertIsSelected()
            onNode(radio("Never")).assertIsNotSelected()
            assertEquals(emptyList(), changes)
        }

    @Test
    fun everyItemHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { RadioGroup(value = "Daily", onValueChange = {}, options = options, optionLabel = { it }) } }

            options.forEach { onNode(radio(it)).assertMinimumTouchTarget() }
        }
}
