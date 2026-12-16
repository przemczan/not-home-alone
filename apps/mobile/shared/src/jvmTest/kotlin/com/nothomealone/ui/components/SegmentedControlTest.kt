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
class SegmentedControlTest {
    private val options = listOf("My", "All", "Completed")

    private fun segment(label: String) = hasText(label) and hasRole(Role.RadioButton)

    @Test
    fun tappingASegmentSelectsIt() =
        runComposeUiTest {
            val changes = mutableListOf<String>()
            setContent {
                NhaTheme {
                    var selected by remember { mutableStateOf("My") }
                    SegmentedControl(
                        options = options,
                        selected = selected,
                        onSelectedChange = {
                            changes += it
                            selected = it
                        },
                        optionLabel = { it },
                    )
                }
            }

            onNode(segment("My")).assertIsEnabled().assertIsSelected()
            onNode(segment("Completed")).assertIsNotSelected().performClick()

            onNode(segment("Completed")).assertIsSelected()
            onNode(segment("My")).assertIsNotSelected()
            assertEquals(listOf("Completed"), changes)
        }

    @Test
    fun disabledIsAnnouncedAndDoesNotChange() =
        runComposeUiTest {
            val changes = mutableListOf<String>()
            setContent {
                NhaTheme {
                    SegmentedControl(
                        options = options,
                        selected = "All",
                        onSelectedChange = { changes += it },
                        optionLabel = { it },
                        enabled = false,
                    )
                }
            }

            options.forEach { onNode(segment(it)).assertIsNotEnabled() }
            onNode(segment("My")).performClick()

            onNode(segment("All")).assertIsSelected()
            assertEquals(emptyList(), changes)
        }

    @Test
    fun everySegmentHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { SegmentedControl(options = options, selected = "My", onSelectedChange = {}, optionLabel = { it }) } }

            options.forEach { onNode(segment(it)).assertMinimumTouchTarget() }
        }
}
