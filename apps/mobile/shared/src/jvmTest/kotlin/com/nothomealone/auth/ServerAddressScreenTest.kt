package com.nothomealone.auth

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.components.hasError
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class ServerAddressScreenTest {
    private val addressField =
        hasContentDescription("Server address") and SemanticsMatcher.keyIsDefined(SemanticsProperties.EditableText)

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    @Test
    fun asksForTheAddressAfterAFixedHttps() =
        runComposeUiTest {
            setContent { NhaTheme { ServerAddressContent(ServerAddressUiState(), onAddressChange = {}, onContinue = {}) } }

            onNode(hasText("Your family's server") and isHeading()).assertIsDisplayed()
            onNode(hasText("Enter the address you open NotHomeAlone at in a browser.")).assertIsDisplayed()
            onNode(hasText("https://")).assertIsDisplayed()
            onNode(hasText("Ask whoever set up NotHomeAlone for your family.")).assertIsDisplayed()
            onNode(button("Continue")).assertIsNotEnabled()
        }

    @Test
    fun typingReachesTheModelAndContinueChecks() =
        runComposeUiTest {
            var typed = ""
            var continued = 0
            setContent {
                var state by mutableStateOf(ServerAddressUiState())
                NhaTheme {
                    ServerAddressContent(
                        state = state,
                        onAddressChange = {
                            typed = it
                            state = state.copy(typed = it)
                        },
                        onContinue = { continued++ },
                    )
                }
            }

            onNode(addressField).performTextInput("home.nowak.family")
            waitForIdle()
            assertEquals("home.nowak.family", typed)

            onNode(button("Continue")).assertIsEnabled().performClick()
            assertEquals(1, continued)
        }

    @Test
    fun showsTheModelsAddressWhenItCleanedIt() =
        runComposeUiTest {
            setContent {
                NhaTheme { ServerAddressContent(ServerAddressUiState(typed = "home.nowak.family"), onAddressChange = {}, onContinue = {}) }
            }

            onNode(addressField and hasText("home.nowak.family")).assertExists()
        }

    @Test
    fun whileCheckingTheButtonWaits() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    ServerAddressContent(
                        ServerAddressUiState(typed = "home.nowak.family", checking = true),
                        onAddressChange = {},
                        onContinue = {},
                    )
                }
            }

            onNode(hasText("Checking the server")).assertIsDisplayed()
            onNode(button("Continue")).assertIsNotEnabled()
        }

    @Test
    fun eachErrorHasItsOwnWordsUnderTheFieldAndTryAgain() =
        runComposeUiTest {
            var error by mutableStateOf(ServerAddressError.Unreachable)
            var retries = 0
            setContent {
                NhaTheme {
                    ServerAddressContent(
                        ServerAddressUiState(typed = "home.nowak.fam", error = error, errorAddress = "home.nowak.fam"),
                        onAddressChange = {},
                        onContinue = { retries++ },
                    )
                }
            }
            val messages =
                mapOf(
                    ServerAddressError.Unreachable to "Can't reach home.nowak.fam. Check the address and your connection.",
                    ServerAddressError.NotNotHomeAlone to "home.nowak.fam isn't a NotHomeAlone server.",
                    ServerAddressError.NeedsHttps to "The address needs https. NotHomeAlone signs in only over a secure connection.",
                    ServerAddressError.UntrustedCertificate to "This phone doesn't trust the server's certificate.",
                )

            messages.forEach { (shown, message) ->
                error = shown
                waitForIdle()
                onNode(hasText(message)).assertIsDisplayed()
                onNode(addressField and hasError(message)).assertExists()
                onNode(hasText("Ask whoever set up NotHomeAlone for your family.")).assertDoesNotExist()
            }
            assertEquals(ServerAddressError.entries.toSet(), messages.keys)

            onNode(button("Try again")).performClick()
            assertEquals(1, retries)
        }
}
