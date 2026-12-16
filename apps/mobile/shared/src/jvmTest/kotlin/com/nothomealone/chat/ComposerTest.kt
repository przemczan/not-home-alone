package com.nothomealone.chat

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ChatComponentFixture.message
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.MentionValue
import com.nothomealone.chat.ui.components.Composer
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** The composer's strips and buttons (design 7.2, 7.4). */
@OptIn(ExperimentalTestApi::class)
class ComposerTest {
    private val events = mutableListOf<String>()
    private val send = hasContentDescription("Send") and hasRole(Role.Button)
    private val attach = hasContentDescription("Attach files") and hasRole(Role.Button)

    private fun ComposeUiTest.showComposer(draft: ComposerDraft) {
        setContent {
            NhaTheme {
                Composer(
                    draft = draft,
                    conversationName = "General",
                    candidates = ChatComponentFixture.members,
                    nameOf = ChatComponentFixture::nameOf,
                    onValueChange = { events += "value ${it.text}" },
                    onSend = { events += "send" },
                    onCancelReply = { events += "cancel reply" },
                    onCancelEdit = { events += "cancel edit" },
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun sendIsOffWhileTheTextIsBlankAndAttachIsOff() =
        runComposeUiTest {
            showComposer(ComposerDraft(value = MentionValue("   ")))

            onNode(send).assertIsNotEnabled()
            onNode(attach).assertIsNotEnabled()
            onNode(hasSetTextAction() and hasContentDescription("Message")).assertExists()
        }

    @Test
    fun sendIsOnWithText() =
        runComposeUiTest {
            showComposer(ComposerDraft(value = MentionValue("Yes, I'll take her")))

            onNode(send).assertIsEnabled().performClick()
            assertEquals(listOf("send"), events)
        }

    @Test
    fun theReplyStripNamesTheAuthorAndItsXCancelsTheReplyOnly() =
        runComposeUiTest {
            val replyTo = message("Can someone take Ola? I'm at work till 18:00.")
            showComposer(ComposerDraft(value = MentionValue("Yes, I'll take her"), replyTo = replyTo))

            onNode(hasText("Replying to Tomek")).assertExists()
            onNode(hasText("Can someone take Ola? I'm at work till 18:00.")).assertExists()
            onNode(hasContentDescription("Cancel reply") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("cancel reply"), events, "the text is left as it is")
            onNode(hasSetTextAction() and hasText("Yes, I'll take her")).assertExists()
        }

    @Test
    fun theEditStripsXCancelsTheEdit() =
        runComposeUiTest {
            val editing = message("Leaving at 16:00.", authorId = ChatComponentFixture.ANNA)
            showComposer(ComposerDraft(value = MentionValue("Leaving at 16:15."), editing = editing))

            onNode(hasText("Edit the message")).assertExists()
            onNode(hasText("Replying to Tomek")).assertDoesNotExist()
            onNode(hasContentDescription("Cancel editing") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("cancel edit"), events)
        }
}
