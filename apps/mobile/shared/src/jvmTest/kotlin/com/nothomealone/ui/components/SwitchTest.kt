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
class SwitchTest {
    @Test
    fun tappingTheLabelledRowTogglesIt() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent {
                NhaTheme {
                    var checked by remember { mutableStateOf(false) }
                    Switch(checked = checked, onCheckedChange = {
                        changes += it
                        checked = it
                    }, label = "Notifications")
                }
            }
            val switch = onNode(hasText("Notifications") and hasRole(Role.Switch))

            switch.assertIsEnabled().assertIsOff().performClick()
            switch.assertIsOn().performClick()
            switch.assertIsOff()
            assertEquals(listOf(true, false), changes)
        }

    @Test
    fun withoutAVisibleLabelItIsNamedByTheLabel() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    var checked by remember { mutableStateOf(true) }
                    Switch(checked = checked, onCheckedChange = { checked = it }, label = "Dark theme", showLabel = false)
                }
            }
            val switch = onNode(hasContentDescription("Dark theme") and hasRole(Role.Switch))

            switch.assertIsOn().performClick()
            switch.assertIsOff()
        }

    @Test
    fun disabledIsAnnouncedAndDoesNotToggle() =
        runComposeUiTest {
            val changes = mutableListOf<Boolean>()
            setContent {
                NhaTheme { Switch(checked = true, onCheckedChange = { changes += it }, label = "Mobile data", enabled = false) }
            }
            val switch = onNode(hasText("Mobile data") and hasRole(Role.Switch))

            switch.assertIsNotEnabled().performClick()
            switch.assertIsOn()
            assertEquals(emptyList(), changes)
        }

    @Test
    fun labelledAndUnlabelledHaveAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        Switch(checked = false, onCheckedChange = {}, label = "Notifications")
                        Switch(checked = false, onCheckedChange = {}, label = "Dark theme", showLabel = false)
                    }
                }
            }

            onNode(hasText("Notifications") and hasRole(Role.Switch)).assertMinimumTouchTarget()
            onNode(hasContentDescription("Dark theme") and hasRole(Role.Switch)).assertMinimumTouchTarget()
        }
}
