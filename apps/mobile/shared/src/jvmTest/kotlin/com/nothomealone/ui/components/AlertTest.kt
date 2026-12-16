package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class AlertTest {
    private val polite = SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite)
    private val notLive = SemanticsMatcher.keyNotDefined(SemanticsProperties.LiveRegion)

    @Test
    fun theTitleAndTextAreReadAsOneItem() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Alert(
                        text = "This phone doesn't show NotHomeAlone's notifications.",
                        title = "Turned off in Android settings",
                        variant = AlertVariant.Warning,
                    )
                }
            }

            onNode(hasText("Turned off in Android settings") and hasText("This phone doesn't show NotHomeAlone's notifications."))
                .assertExists()
        }

    @Test
    fun warningAndDangerAreAnnouncedPolitely() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        AlertVariant.entries.forEach { Alert(text = it.name, variant = it) }
                    }
                }
            }

            onNode(hasText("Info") and notLive).assertExists()
            onNode(hasText("Success") and notLive).assertExists()
            onNode(hasText("Warning") and polite).assertExists()
            onNode(hasText("Danger") and polite).assertExists()
        }

    @Test
    fun theActionIsItsOwnButton() =
        runComposeUiTest {
            var retries = 0
            setContent {
                NhaTheme {
                    Alert(
                        text = "Couldn't save the list.",
                        variant = AlertVariant.Danger,
                        action = { Button(text = "Try again", onClick = { retries++ }, variant = ButtonVariant.Ghost) },
                    )
                }
            }

            onNode(hasText("Try again") and hasRole(Role.Button)).assertMinimumTouchTarget().performClick()
            assertEquals(1, retries)
        }
}
