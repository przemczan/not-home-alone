package com.nothomealone.version

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

@OptIn(ExperimentalTestApi::class)
class NewerAppNoticeTest {
    @Test
    fun aNewerAppCanBeHidden() =
        runComposeUiTest {
            var updates = 0
            var dismissals = 0
            setContent {
                NhaTheme { NewerAppNotice(NewerAppBanner.Available, onUpdate = { updates++ }, onDismiss = { dismissals++ }) }
            }

            onNode(hasText("A new version of the app is available.")).assertIsDisplayed()
            onNode(hasText("Update") and hasRole(Role.Button)).performClick()
            onNode(hasContentDescription("Dismiss") and hasRole(Role.Button)).performClick()
            assertEquals(1, updates)
            assertEquals(1, dismissals)
        }

    @Test
    fun nearTheSunsetItNamesTheDateAndCantBeHidden() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    NewerAppNotice(
                        NewerAppBanner.UpdateBy(Instant.parse("2027-06-30T12:00:00Z")),
                        onUpdate = {},
                        onDismiss = {},
                        timeZone = TimeZone.UTC,
                    )
                }
            }

            onNode(hasText("Update the app by 30 June 2027 to keep using it.")).assertIsDisplayed()
            onNode(hasText("Update") and hasRole(Role.Button)).assertIsDisplayed()
            onNode(hasContentDescription("Dismiss")).assertDoesNotExist()
        }
}
