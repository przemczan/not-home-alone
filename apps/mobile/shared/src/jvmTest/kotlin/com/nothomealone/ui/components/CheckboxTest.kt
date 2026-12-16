package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class CheckboxTest {
    @Test
    fun tappingTheLabelledRowTogglesIt() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent {
                NhaTheme {
                    var checked by remember { mutableStateOf(false) }
                    Checkbox(checked = checked, onCheckedChange = {
                        changes += it
                        checked = it
                    }, label = "Milk")
                }
            }
            val checkbox = onNode(hasText("Milk") and hasRole(Role.Checkbox))

            checkbox.assertIsEnabled().assertIsOff().performClick()
            checkbox.assertIsOn().performClick()
            checkbox.assertIsOff()
            assertEquals(listOf(true, false), changes)
        }

    @Test
    fun roundWithoutAVisibleLabelIsNamedByTheLabel() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    var checked by remember { mutableStateOf(false) }
                    Checkbox(
                        checked = checked,
                        onCheckedChange = { checked = it },
                        label = "Apples",
                        shape = CheckboxShape.Round,
                        showLabel = false,
                    )
                }
            }
            val checkbox = onNode(hasContentDescription("Apples") and hasRole(Role.Checkbox))

            checkbox.assertIsOff().performClick()
            checkbox.assertIsOn()
        }

    @Test
    fun disabledIsAnnouncedAndDoesNotToggle() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent {
                NhaTheme { Checkbox(checked = true, onCheckedChange = { changes += it }, label = "Done by Jan", enabled = false) }
            }
            val checkbox = onNode(hasText("Done by Jan") and hasRole(Role.Checkbox))

            checkbox.assertIsNotEnabled().performClick()
            checkbox.assertIsOn()
            assertEquals(emptyList(), changes)
        }

    @Test
    fun everyShapeHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        Checkbox(checked = false, onCheckedChange = {}, label = "A")
                        Checkbox(checked = false, onCheckedChange = {}, label = "B", shape = CheckboxShape.Round)
                        Checkbox(checked = false, onCheckedChange = {}, label = "C", showLabel = false)
                        Checkbox(checked = false, onCheckedChange = {}, label = "D", shape = CheckboxShape.Round, showLabel = false)
                    }
                }
            }

            onNode(hasText("A") and hasRole(Role.Checkbox)).assertMinimumTouchTarget()
            onNode(hasText("B") and hasRole(Role.Checkbox)).assertMinimumTouchTarget()
            onNode(hasContentDescription("C") and hasRole(Role.Checkbox)).assertMinimumTouchTarget()
            onNode(hasContentDescription("D") and hasRole(Role.Checkbox)).assertMinimumTouchTarget()
        }
}
