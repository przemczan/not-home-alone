package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_input_invalid
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class InputTest {
    // A text field by its label: the node with editable text, which a disabled field still has (but no
    // SetText action).
    private fun textField(label: String): SemanticsMatcher {
        val editable = SemanticsMatcher.keyIsDefined(SemanticsProperties.EditableText)
        return hasContentDescription(label) and editable
    }

    @Test
    fun fieldLabelNamesTheInputAndTypingReachesTheState() =
        runComposeUiTest {
            val state = TextFieldState()
            setContent {
                NhaTheme {
                    Field(label = "Server address", hint = "Your family's server") { Input(state = state, field = it) }
                }
            }

            onNode(textField("Server address")).assertIsEnabled().performTextInput("home.example")

            onNode(textField("Server address")).assertTextEquals("home.example", includeEditableText = true)
            assertEquals("home.example", state.text.toString())
            onNodeWithText("Your family's server").assertExists()
        }

    @Test
    fun inputTransformationKeepsOutWhatItRejects() =
        runComposeUiTest {
            val state = TextFieldState()
            val digitsOnly = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }
            setContent { NhaTheme { Input(state = state, inputTransformation = digitsOnly, contentDescription = "Code") } }

            onNode(textField("Code")).performTextInput("12")
            onNode(textField("Code")).performTextInput("a")

            onNode(textField("Code")).assertTextEquals("12", includeEditableText = true)
            assertEquals("12", state.text.toString())
        }

    @Test
    fun fieldErrorIsAnnouncedOnTheInput() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Field(label = "Server address", error = "This isn't a server address") {
                        Input(state = rememberTextFieldState("home"), field = it)
                    }
                }
            }

            onNode(textField("Server address")).assert(hasError("This isn't a server address"))
            onNodeWithText("This isn't a server address").assertExists()
        }

    @Test
    fun inputWithoutAnErrorAnnouncesNone() =
        runComposeUiTest {
            setContent { NhaTheme { Input(state = rememberTextFieldState(), contentDescription = "Search") } }

            onNode(textField("Search")).assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Error))
        }

    @Test
    fun isErrorOutsideAFieldAnnouncesTheGenericError() =
        runComposeUiTest {
            var message = ""
            setContent {
                message = stringResource(Res.string.mobile_components_input_invalid)
                NhaTheme { Input(state = rememberTextFieldState("home"), isError = true, contentDescription = "Address") }
            }

            waitForIdle()
            onNode(textField("Address")).assert(hasError(message))
        }

    @Test
    fun disabledIsAnnounced() =
        runComposeUiTest {
            val state = TextFieldState()
            setContent {
                NhaTheme {
                    Field(label = "Server address") { Input(state = state, field = it, enabled = false) }
                }
            }

            // Not enabled, and no SetText action: neither typing nor a screen reader can change it.
            onNode(textField("Server address"))
                .assertIsNotEnabled()
                .assert(SemanticsMatcher.keyNotDefined(SemanticsActions.SetText))
            assertEquals("", state.text.toString())
        }

    @Test
    fun inputIsAtLeastTheMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        Input(state = rememberTextFieldState(), contentDescription = "Search")
                        Field(label = "Server address") { Input(state = rememberTextFieldState(), field = it) }
                    }
                }
            }

            onNode(textField("Search")).assertMinimumTouchTarget()
            onNode(textField("Server address")).assertMinimumTouchTarget()
        }
}
