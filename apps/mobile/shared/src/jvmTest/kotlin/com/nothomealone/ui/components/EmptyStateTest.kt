package com.nothomealone.ui.components

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class EmptyStateTest {
    @Test
    fun theTitleIsAHeadingAboveItsLineAndAction() =
        runComposeUiTest {
            var clicks = 0
            setContent {
                NhaTheme {
                    EmptyState(
                        icon = Res.drawable.ic_shopping_cart,
                        title = "No lists yet",
                        text = "Make a list for the weekly shop.",
                        action = { Button(text = "New list", onClick = { clicks++ }) },
                    )
                }
            }

            onNode(hasText("No lists yet") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertExists()
            onNodeWithText("Make a list for the weekly shop.").assertExists()
            onNode(hasText("New list") and hasRole(Role.Button)).assertMinimumTouchTarget().performClick()
            assertEquals(1, clicks)
        }
}
