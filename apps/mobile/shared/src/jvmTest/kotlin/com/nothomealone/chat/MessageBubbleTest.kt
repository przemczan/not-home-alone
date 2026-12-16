package com.nothomealone.chat

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.text.font.FontWeight
import com.nothomealone.chat.ChatComponentFixture.ANNA
import com.nothomealone.chat.ChatComponentFixture.JAN
import com.nothomealone.chat.ChatComponentFixture.TOMEK
import com.nothomealone.chat.ChatComponentFixture.message
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.chat.ui.components.MessageBubble
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

/** What [MessageBubble] shows of a message (design 7.2). */
@OptIn(ExperimentalTestApi::class)
class MessageBubbleTest {
    private val events = mutableListOf<String>()

    @Test
    fun aMentionOfTheViewerIsBoldAndTheQuoteJumpsToTheOriginal() =
        runComposeUiTest {
            val quoted = ReplyQuote("m0", TOMEK, "Swimming is at 16:30", 0, null, deleted = false)
            val shown =
                message("<@$ANNA> can Kuba come over? Ask <@$TOMEK>", authorId = JAN)
                    .copy(replyTo = quoted, reactions = listOf(Reaction("👍", listOf(ANNA, TOMEK))))
            setContent {
                NhaTheme {
                    MessageBubble(
                        message = shown,
                        author = ChatComponentFixture.jan,
                        viewerId = ANNA,
                        position = GroupPosition.First,
                        time = "09:15",
                        nameOf = ChatComponentFixture::nameOf,
                        onLongPress = { events += "long press" },
                        onToggleReaction = { events += "toggle $it" },
                        onOpenQuote = { events += "open $it" },
                    )
                }
            }
            waitForIdle()

            val text =
                onNode(hasText("@Anna Kowalska can Kuba come over? Ask @Tomek", substring = true), useUnmergedTree = true)
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsProperties.Text)
                    ?.single()
            assertNotNull(text)
            val weightOf = { name: String ->
                text.spanStyles
                    .single { text.text.substring(it.start, it.end) == name }
                    .item.fontWeight
            }
            assertEquals(FontWeight.Bold, weightOf("@Anna Kowalska"))
            assertEquals(FontWeight.W500, weightOf("@Tomek"))

            onNode(hasText("Jan", substring = false), useUnmergedTree = true).assertExists()
            onNode(hasText("Swimming is at 16:30", substring = true)).performClick()
            onNode(
                SemanticsMatcher("thumbs up chip") {
                    it.config.getOrNull(SemanticsProperties.ContentDescription)?.contains("Thumbs up: you, Tomek") ==
                        true
                },
            ).performClick()

            assertEquals(listOf("open m0", "toggle 👍"), events)
        }
}
