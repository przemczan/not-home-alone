package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import com.nothomealone.chat.ChatComponentFixture.ANNA
import com.nothomealone.chat.ChatComponentFixture.JAN
import com.nothomealone.chat.ChatComponentFixture.TOMEK
import com.nothomealone.chat.ChatComponentFixture.message
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.chat.ui.components.ChatMessage
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.time.Instant

/** What [ChatMessage] shows of a message (design 7.2, design-system 0017). */
@OptIn(ExperimentalTestApi::class)
class ChatMessageTest {
    private val events = mutableListOf<String>()
    private lateinit var colors: NhaColors

    private fun ComposeUiTest.show(
        shown: Message,
        position: GroupPosition = GroupPosition.First,
    ) {
        setContent {
            NhaTheme {
                colors = NhaTheme.colors
                CompositionLocalProvider(LocalLinkedModules provides MessageLinksFixture.linkedModules) {
                    ChatMessage(
                        message = shown,
                        author = ChatComponentFixture.members.first { it.id == shown.authorId },
                        viewerId = ANNA,
                        position = position,
                        time = "09:15",
                        nameOf = ChatComponentFixture::nameOf,
                        onOptions = { events += "options" },
                        onToggleReaction = { events += "toggle $it" },
                        onOpenQuote = { events += "open $it" },
                        onOpenLink = { events += "open link $it" },
                        modifier = Modifier.testTag(ROW),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.colorOf(text: String): Color {
        val results = mutableListOf<TextLayoutResult>()
        onNode(hasText(text), useUnmergedTree = true)
            .fetchSemanticsNode()
            .config[SemanticsActions.GetTextLayoutResult]
            .action
            ?.invoke(results)
        return results
            .single()
            .layoutInput.style.color
    }

    @Test
    fun aMentionOfTheViewerIsFilledAndTheQuoteJumpsToTheOriginal() =
        runComposeUiTest {
            val quoted = ReplyQuote("m0", TOMEK, "Swimming is at 16:30", 0, null, link = null, deleted = false)
            show(
                message("<@$ANNA> can Kuba come over? Ask <@$TOMEK>", authorId = JAN)
                    .copy(replyTo = quoted, reactions = listOf(Reaction("👍", listOf(ANNA, TOMEK)))),
            )

            val text =
                onNode(hasText("@Anna Kowalska can Kuba come over? Ask @Tomek", substring = true), useUnmergedTree = true)
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsProperties.Text)
                    ?.single()
            assertNotNull(text)
            val styleOf = { name: String ->
                text.spanStyles
                    .single { text.text.substring(it.start, it.end) == name }
                    .item
            }
            assertEquals(FontWeight.W600, styleOf("@Anna Kowalska").fontWeight)
            assertEquals(colors.brand, styleOf("@Anna Kowalska").background)
            assertEquals(FontWeight.W500, styleOf("@Tomek").fontWeight)
            assertEquals(colors.brandSubtle, styleOf("@Tomek").background)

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

    @Test
    fun anAvailableLinkIsACardWithItsModuleThatOpensTheItem() =
        runComposeUiTest {
            show(message("Here's what to pack", authorId = JAN, link = MessageLinksFixture.note))

            onNode(hasText("Notes"), useUnmergedTree = true).assertExists()
            onNode(hasText("Pool bag checklist"), useUnmergedTree = true).performClick()

            assertEquals(listOf("open link /notes/n1"), events)
        }

    @Test
    fun anItemWithNoTitleShowsAsUntitled() =
        runComposeUiTest {
            show(message("", authorId = JAN, link = MessageLinksFixture.note.copy(title = " ")))

            onNode(hasText("Untitled"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun aLinkIntoASwitchedOffModuleSaysSoAndOpensOnlyTheMessagesOptions() =
        runComposeUiTest {
            show(message("", authorId = JAN, link = MessageLinksFixture.switchedOff))
            onNode(hasText("Shopping is switched off"), useUnmergedTree = true).performClick()

            assertEquals(listOf("options"), events)
        }

    @Test
    fun aLinkTheViewerCantOpenSaysNotAvailableAndOpensOnlyTheMessagesOptions() =
        runComposeUiTest {
            show(message("", authorId = JAN, link = MessageLinksFixture.notAvailable))
            onNode(hasText("Not available"), useUnmergedTree = true).performClick()

            assertEquals(listOf("options"), events)
        }

    @Test
    fun theQuoteOfALinkAloneShowsItsLabel() =
        runComposeUiTest {
            val quoted = ReplyQuote("m0", TOMEK, "", 0, null, link = MessageLinksFixture.switchedOff, deleted = false)
            show(message("I'll ask", authorId = JAN).copy(replyTo = quoted))

            onNode(hasText("Shopping is switched off"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theViewersOwnMessageIsNamedInEmberAndOthersInTheTextColour() =
        runComposeUiTest {
            show(message("On my way", authorId = ANNA))

            onNode(hasText("Anna Kowalska"), useUnmergedTree = true).assertExists()
            onNode(hasText("09:15"), useUnmergedTree = true).assertExists()
            assertEquals(colors.brandSubtleForeground, colorOf("Anna Kowalska"))
            assertEquals(colors.foreground, colorOf("On my way"))
        }

    @Test
    fun anothersNameIsInTheTextColour() =
        runComposeUiTest {
            show(message("On my way", authorId = TOMEK))

            assertEquals(colors.foreground, colorOf("Tomek"))
        }

    @Test
    fun aMessageMentioningTheViewerIsTintedWithABarAtItsEdge() =
        runComposeUiTest {
            show(message("<@$ANNA> can you pick up Ola?", authorId = TOMEK), position = GroupPosition.Middle)

            val pixels = onNodeWithTag(ROW).captureToImage().toPixelMap()
            val middle = pixels.height / 2
            assertEquals(colors.indicator, pixels[0, middle])
            assertEquals(colors.brandSubtle, pixels[pixels.width - 1, middle])
        }

    @Test
    fun theViewersOwnMentionOfThemselvesIsNotTinted() =
        runComposeUiTest {
            show(message("Note to self <@$ANNA>", authorId = ANNA), position = GroupPosition.Middle)

            val pixels = onNodeWithTag(ROW).captureToImage().toPixelMap()
            val middle = pixels.height / 2
            assertNotEquals(colors.indicator, pixels[0, middle])
            assertNotEquals(colors.brandSubtle, pixels[pixels.width - 1, middle])
        }

    @Test
    fun aFollowingMessageLeavesOutTheNameAndADeletedOneSaysSo() =
        runComposeUiTest {
            show(
                message("gone", authorId = TOMEK).copy(deletedAt = Instant.parse("2026-12-16T08:05:00Z")),
                position = GroupPosition.Last,
            )

            onNode(hasText("Tomek"), useUnmergedTree = true).assertDoesNotExist()
            onNode(hasText("gone"), useUnmergedTree = true).assertDoesNotExist()
            onNode(hasText("Message deleted"), useUnmergedTree = true).assertExists()
        }

    private companion object {
        const val ROW = "row"
    }
}
