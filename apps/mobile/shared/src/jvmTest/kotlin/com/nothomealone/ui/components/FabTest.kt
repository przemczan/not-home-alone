package com.nothomealone.ui.components

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

// A Fab has no disabled state: a screen's one main action is always available.
@OptIn(ExperimentalTestApi::class)
class FabTest {
    @Test
    fun clickCallsOnClick() =
        runComposeUiTest {
            var clicks = 0
            setContent { NhaTheme { Fab(Res.drawable.ic_plus, contentDescription = "New list", onClick = { clicks++ }) } }

            onNode(hasContentDescription("New list") and hasRole(Role.Button)).assertIsEnabled().performClick()

            assertEquals(1, clicks)
        }

    @Test
    fun hasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { Fab(Res.drawable.ic_plus, contentDescription = "New list", onClick = {}) } }

            onNode(hasContentDescription("New list") and hasRole(Role.Button)).assertMinimumTouchTarget()
        }
}
