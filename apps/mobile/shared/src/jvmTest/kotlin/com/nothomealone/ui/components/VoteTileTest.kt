package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class VoteTileTest {
    /** A tap votes and holding never does; without actions there is nothing to tap. */
    @Test
    fun aTapVotesAndHoldingOpensTheOptions() =
        runDesktopComposeUiTest {
            val calls = mutableListOf<String>()
            setContent {
                NhaTheme {
                    Column {
                        VoteTile(
                            text = "Pizza",
                            voters = emptyList(),
                            share = 0f,
                            mine = true,
                            strong = true,
                            description = "Pizza, no votes",
                            actions = VoteTileActions({ calls += "vote" }, { calls += "hold" }, "Options"),
                        )
                        VoteTile("Sushi", emptyList(), 0f, mine = false, strong = false, description = "Sushi, no votes", actions = null)
                    }
                }
            }
            val pizza = onNode(hasContentDescription("Pizza, no votes")).assertHasClickAction().assertIsOn()
            pizza.performClick()
            pizza.performTouchInput { longClick() }
            assertEquals(listOf("vote", "hold"), calls)
            onNode(hasContentDescription("Sushi, no votes")).assertHasNoClickAction()
        }
}
