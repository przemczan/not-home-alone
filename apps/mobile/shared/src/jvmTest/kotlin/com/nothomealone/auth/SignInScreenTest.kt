package com.nothomealone.auth

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class SignInScreenTest {
    private var signIns = 0
    private var cancels = 0
    private var changes = 0
    private val back = SystemBack()

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(step: SignInStep) {
        setContent {
            back.Provide {
                NhaTheme {
                    SignInContent(
                        state = SignInUiState(server = testServer, release = "1.4.2", step = step),
                        onSignIn = { signIns++ },
                        onCancelFinishing = { cancels++ },
                        onChangeServer = { changes++ },
                    )
                }
            }
        }
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    @Test
    fun readyShowsTheServerAndOpensTheBrowser() =
        runComposeUiTest {
            show(SignInStep.Ready)

            onNode(hasText("Sign in") and isHeading()).assertIsDisplayed()
            onNode(hasText("Sign in to NotHomeAlone on your family's server.")).assertIsDisplayed()
            onNode(hasText("home.nowak.family")).assertIsDisplayed()
            onNode(hasText("NotHomeAlone 1.4.2")).assertIsDisplayed()
            onNode(
                hasText("Your browser opens the sign-in page, so your passkeys and saved passwords work as usual."),
            ).assertIsDisplayed()

            onNode(button("Sign in in your browser")).performClick()
            assertEquals(1, signIns)
            onNode(button("Change")).performClick()
            assertEquals(1, changes)
        }

    @Test
    fun backOnReadyChangesTheServer() =
        runComposeUiTest {
            show(SignInStep.Ready)

            pressBack()

            assertEquals(1, changes)
        }

    @Test
    fun finishingNamesTheServerAndBackCancels() =
        runComposeUiTest {
            show(SignInStep.Finishing)

            onNode(hasText("Finishing sign-in…") and isHeading()).assertIsDisplayed()
            onNode(hasText("Linking this phone to home.nowak.family.")).assertIsDisplayed()
            onNode(button("Sign in in your browser")).assertDoesNotExist()

            pressBack()

            assertEquals(1, cancels)
            assertEquals(0, changes)
        }

    @Test
    fun failedOffersTryAgainAndChangeServer() =
        runComposeUiTest {
            show(SignInStep.Failed)

            onNode(hasText("Couldn't sign in") and isHeading()).assertIsDisplayed()
            onNode(hasText("Signing in took too long, or it was cancelled in the browser. Try again.")).assertIsDisplayed()
            onNode(hasText("home.nowak.family")).assertIsDisplayed()

            onNode(button("Try again")).performClick()
            assertEquals(1, signIns)
            onNode(button("Change server")).performClick()
            assertEquals(1, changes)

            pressBack()
            assertEquals(2, changes)
        }
}
