package com.nothomealone.location.phone

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test

/** The one-time notice a Child gets, over any screen. */
@OptIn(ExperimentalTestApi::class)
class LocationNoticePanelTest {
    @Test
    fun onlyGotItClosesTheNotice() =
        runComposeUiTest {
            var names by mutableStateOf<List<String>?>(listOf("Anna", "Tomek"))
            setContent { NhaTheme { LocationNoticeOverScreen(names, onGotIt = { names = null }) } }
            val body = hasText("Anna and Tomek, your parents", substring = true)
            waitForIdle()

            onAllNodes(isRoot()).onLast().performKeyInput { pressKey(Key.Escape) }
            waitForIdle()
            onNode(body).assertExists()

            onNode(hasText("Got it") and hasRole(Role.Button)).performClick()
            waitForIdle()
            onNode(body).assertDoesNotExist()
        }
}
