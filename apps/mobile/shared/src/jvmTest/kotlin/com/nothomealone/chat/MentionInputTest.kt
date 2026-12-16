package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatComponentFixture.ANNA
import com.nothomealone.chat.ChatComponentFixture.TOMEK
import com.nothomealone.chat.ChatComponentFixture.TOSIA
import com.nothomealone.chat.data.MentionRange
import com.nothomealone.chat.data.MentionValue
import com.nothomealone.chat.data.storedText
import com.nothomealone.chat.ui.components.MENTION_LIST_TAG
import com.nothomealone.chat.ui.components.MentionInput
import com.nothomealone.chat.ui.components.mentionRowTag
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** Typing a mention in [MentionInput] (design 7.9). */
@OptIn(ExperimentalTestApi::class)
class MentionInputTest {
    private var value = MentionValue()
    private val field = hasSetTextAction()

    private fun ComposeUiTest.showInput() {
        setContent {
            NhaTheme {
                var current by remember { mutableStateOf(MentionValue()) }
                MentionInput(
                    value = current,
                    onValueChange = {
                        current = it
                        value = it
                    },
                    candidates = ChatComponentFixture.members,
                    contentDescription = "Message",
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun typingAtAndAPrefixListsTheMatchingMembers() =
        runComposeUiTest {
            showInput()
            onNode(hasTestTag(MENTION_LIST_TAG)).assertDoesNotExist()

            onNode(field).performTextInput("Who's free? @to")
            waitForIdle()

            onNode(hasTestTag(MENTION_LIST_TAG)).assertExists()
            onNode(hasTestTag(mentionRowTag(TOMEK))).assertExists()
            // "Tosia Nowak" matches by her first word, Anna Kowalska by none.
            onNode(hasTestTag(mentionRowTag(TOSIA))).assertExists()
            onNode(hasTestTag(mentionRowTag(ANNA))).assertDoesNotExist()
        }

    @Test
    fun theListIsTheMembersPane() =
        runComposeUiTest {
            showInput()
            onNode(field).performTextInput("@")
            waitForIdle()

            onNode(hasTestTag(MENTION_LIST_TAG) and hasContentDescription("Members")).assertExists()
            onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, "Members")).assertCountEquals(1)
        }

    @Test
    fun pickingAMemberPutsTheMentionInAsOnePiece() =
        runComposeUiTest {
            showInput()
            onNode(field).performTextInput("Hi @kow")
            waitForIdle()

            onNode(hasTestTag(mentionRowTag(ANNA))).performClick()
            waitForIdle()

            assertEquals(MentionValue("Hi @Anna Kowalska ", listOf(MentionRange(3, 17, ANNA))), value)
            assertEquals("Hi <@$ANNA>", storedText(value))
            onNode(hasTestTag(MENTION_LIST_TAG)).assertDoesNotExist()
            onNode(field and hasText("Hi @Anna Kowalska ")).assertExists()

            // Backspace into the mention takes all of it.
            onNode(field).performTextReplacement("Hi @Anna Kowalsk")
            waitForIdle()
            assertEquals(MentionValue("Hi "), value)
        }

    @Test
    fun aSpaceAfterAWordThatMatchesNobodyClosesTheList() =
        runComposeUiTest {
            showInput()
            onNode(field).performTextInput("@zz")
            waitForIdle()
            onNode(hasTestTag(MENTION_LIST_TAG)).assertDoesNotExist()
        }
}
