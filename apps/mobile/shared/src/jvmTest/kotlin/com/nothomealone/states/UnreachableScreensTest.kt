package com.nothomealone.states

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.NotOpenContent
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class UnreachableScreensTest {
    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    @Test
    fun aSwitchedOffModuleOffersToday() =
        runComposeUiTest {
            var today = 0
            setContent { NhaTheme { SwitchedOffScreen(module = "Tasks", onGoToToday = { today++ }, onBack = {}) } }

            onNode(hasText("Tasks is switched off") and isHeading()).assertIsDisplayed()
            onNode(hasText("An admin can switch it on again in Settings › Family.")).assertIsDisplayed()
            onNode(button("Go to Today")).performClick()
            assertEquals(1, today)
        }

    @Test
    fun aScreenNotOpenToTheViewerSaysWhomToAsk() =
        runComposeUiTest {
            var today = 0
            var viewer by mutableStateOf(MembersStates.tomekViewer)
            var row by mutableStateOf(FamilyRow.Backups)
            setContent {
                NhaTheme { NotOpenContent("Backups", row, viewer, listOf(MembersStates.anna), onGoToToday = { today++ }, onBack = {}) }
            }

            onNode(hasText("Backups")).assertIsDisplayed()
            onNode(hasText("Not open to you")).assertIsDisplayed()
            onNode(hasText("Only admins see this") and isHeading()).assertIsDisplayed()
            onNode(hasText("Ask Anna if you need it.")).assertIsDisplayed()
            onNode(button("Go to Today")).performClick()
            assertEquals(1, today)

            // An admin who doesn't act as one yet needs nobody else.
            viewer = MembersStates.annaViewer.copy(secondFactorEnrolmentRequired = true)
            waitForIdle()
            onNode(hasText("You act as a Parent, not an admin, until you add a passkey or an authenticator app.")).assertIsDisplayed()

            row = FamilyRow.Members
            waitForIdle()
            onNode(hasText("Ask a Parent if you need it.")).assertIsDisplayed()
        }
}
