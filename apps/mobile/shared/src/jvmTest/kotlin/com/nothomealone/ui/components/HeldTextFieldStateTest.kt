package com.nothomealone.ui.components

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runComposeUiTest
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class HeldTextFieldStateTest {
    @Test
    fun keepsWhatWasTypedWhileAnEarlierEditCameBackAndTakesTheViewModelsOwnChange() =
        runComposeUiTest {
            val edits = mutableListOf<String>()
            var held by mutableStateOf("")
            lateinit var field: TextFieldState
            setContent { field = rememberHeldTextFieldState(held) { edits += it } }

            for (typed in listOf("l", "lo", "loc")) {
                runOnIdle { field.setTextAndPlaceCursorAtEnd(typed) }
            }
            runOnIdle { held = "l" }
            runOnIdle { assertEquals("loc", field.text.toString()) }
            runOnIdle { held = "loc" }
            runOnIdle { assertEquals("loc", field.text.toString()) }

            runOnIdle { held = "" }
            runOnIdle { assertEquals("", field.text.toString()) }
            assertEquals(listOf("l", "lo", "loc"), edits)
        }
}
