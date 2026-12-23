package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class WeekdayPickerTest {
    @Test
    fun aDayIsWideEnoughToTouchInTheDockOfANarrowPhone() =
        runComposeUiTest {
            setContent {
                // A 360 dp phone less the dock's 8 dp at each side.
                NhaTheme { Box(Modifier.width(344.dp)) { WeekdayPicker(picked = emptySet(), onToggle = {}) } }
            }
            onAllNodes(hasRole(Role.Checkbox)).onFirst().assertMinimumTouchTarget()
        }
}
