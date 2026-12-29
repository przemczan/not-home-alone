package com.nothomealone.location

import androidx.compose.ui.test.DesktopComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.runDesktopComposeUiTest
import com.nothomealone.location.setup.LocationSetupActions
import com.nothomealone.location.setup.LocationSetupContent
import com.nothomealone.location.setup.LocationSetupUiState
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.SetupPurpose
import com.nothomealone.location.setup.SetupStep
import com.nothomealone.location.setup.SetupWords
import com.nothomealone.location.setup.androidSetupWords
import com.nothomealone.location.setup.iphoneSetupWords
import kotlin.test.Test
import kotlin.test.assertTrue

/** What the first permission step says before its button opens the platform's location prompt. */
@OptIn(ExperimentalTestApi::class)
class LocationSetupScreenTest {
    @Test
    fun sharingShowsTheDisclosureBeforeAndroidAsks() = onASmallPhone { assertDisclosureInSight(above = "Not now") }

    @Test
    fun aChildWithoutControlSeesTheDisclosureBeforeAndroidAsks() =
        onASmallPhone(childWithoutControl = true) { assertDisclosureInSight(above = "Continue") }

    @Test
    fun ownRemindersShowTheDisclosureBeforeAndroidAsks() =
        onASmallPhone(SetupPurpose.OwnReminders) { assertDisclosureInSight(above = "Not now") }

    @Test
    fun theOfferForOwnRemindersShowsTheDisclosureBeforeAndroidAsks() =
        onASmallPhone(SetupPurpose.OwnRemindersOffer) { assertDisclosureInSight(above = "Not now") }

    @Test
    fun theOfferForConnectionsShowsTheDisclosureBeforeAndroidAsks() =
        onASmallPhone(SetupPurpose.ConnectionsOffer) { assertDisclosureInSight(above = "Not now") }

    @Test
    fun anIphonesFirstStepShowsNoDisclosure() =
        onASmallPhone(words = iphoneSetupWords) {
            onNodeWithText("NotHomeAlone collects location data", substring = true).assertDoesNotExist()
        }

    /** The whole disclosure is in view without scrolling, clear of the dock whose top button is [above]. */
    private fun DesktopComposeUiTest.assertDisclosureInSight(above: String) {
        val disclosure = onNodeWithText(DISCLOSURE).getUnclippedBoundsInRoot()
        val button = onNodeWithText(above).getUnclippedBoundsInRoot()
        assertTrue(disclosure.bottom < button.top, "The disclosure ends at ${disclosure.bottom}, under the button at ${button.top}")
    }

    private fun onASmallPhone(
        purpose: SetupPurpose = SetupPurpose.Sharing,
        childWithoutControl: Boolean = false,
        words: SetupWords = androidSetupWords,
        check: DesktopComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 640) {
        setContent {
            LocationHost {
                LocationSetupContent(
                    uiState =
                        LocationSetupUiState(
                            step = SetupStep.Location,
                            number = 1,
                            count = 3,
                            atStart = PhoneReadiness(),
                            phone = PhoneReadiness(),
                            backgroundOption = null,
                            childWithoutControl = childWithoutControl,
                            purpose = purpose,
                            words = words,
                            connections = LocationStates.annaKnown,
                        ),
                    actions = LocationSetupActions(),
                )
            }
        }
        check()
    }

    private companion object {
        /** Google Play's words (docs/location/play-submission.md#the-disclosure-screen). */
        const val DISCLOSURE =
            "NotHomeAlone collects location data to enable your own reminders at a place, the family map, place alerts, " +
                "“locate now” and telling connected services when you're at a family place, even when the app is closed or not in use."
    }
}
