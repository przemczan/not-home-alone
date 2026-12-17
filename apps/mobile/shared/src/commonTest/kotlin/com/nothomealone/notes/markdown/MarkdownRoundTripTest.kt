package com.nothomealone.notes.markdown

import com.nothomealone.notes.markdown.MarkdownBlock.Heading
import com.nothomealone.notes.markdown.MarkdownBlock.ListItem
import com.nothomealone.notes.markdown.MarkdownBlock.Paragraph
import com.nothomealone.notes.markdown.MarkdownBlock.Quote
import com.nothomealone.notes.markdown.MarkdownBlock.Verbatim
import com.nothomealone.notes.markdown.MarkdownInline.HardBreak
import com.nothomealone.notes.markdown.MarkdownInline.Literal
import com.nothomealone.notes.markdown.MarkdownInline.Text
import kotlin.test.Test
import kotlin.test.assertEquals

private val bold = MarkdownMarks(bold = true)
private val italic = MarkdownMarks(italic = true)

private fun roundTrip(markdown: String): String = MarkdownWriter.write(MarkdownParser.parse(markdown))

private fun assertRoundTrips(vararg markdown: String) {
    markdown.forEach { assertEquals(it, roundTrip(it), "round trip of ${it.replace("\n", "\\n")}") }
}

class MarkdownRoundTripTest {
    @Test
    fun paragraphsAndHeadings() {
        assertRoundTrips("Hello", "One\n\nTwo", "# Shopping\n\n## This week\n\n### Monday", "## ", "## **Bold** heading")
    }

    @Test
    fun boldAndItalic() {
        assertRoundTrips(
            "Buy **milk** today",
            "Buy *bread* today",
            "***Hello***",
            "**a***b*",
            "***x**y*",
            "**a *b* c**",
            "a **b** c",
            "**a b**",
        )
    }

    @Test
    fun lists() {
        assertRoundTrips(
            "- milk\n- bread",
            "1. wash\n2. dry",
            "- a\n- b\n  - c\n  - d\n- e",
            "3. a\n4. b",
            "1. a\n   1. b\n2. c",
            "9. i0\n10. i1\n11. i2",
            "10. a\n    - b",
            "- a\n  1. b\n  2. c",
            "1. a\n2. b\n\n- c",
            "- a\n  - b\n    - c",
            "- a\n- \n- b",
            "- a\n  - &nbsp;",
        )
    }

    @Test
    fun quotes() {
        assertRoundTrips("> Back by six", "> q\n>\n> r", "> # h\n>\n> p\n>\n> - x\n> - y", "> > nested")
    }

    @Test
    fun links() {
        assertRoundTrips(
            "See [the plan](https://example.invalid/plan) and [home](/home)",
            "[***x***](/h)",
            "[**x** y](/h)",
            "**a [x](/h) b**",
            "[x](/a)[y](/b)",
            "wow\\![x](/h)",
            "[mail](mailto:gran@example.invalid)",
        )
    }

    @Test
    fun hardAndSoftBreaks() {
        assertRoundTrips("a  \nb", "*a*  \n*b*", "**a**  \nb", "> a  \n> b", "- a  \nb", "line\nsoft")
    }

    @Test
    fun escapingOfTypedCharacters() {
        assertRoundTrips("2\\*3 = 6 \\[note\\] a\\_b c\\~d e\\`f \\\\ g!", "a &amp; b &lt; c &gt; d", "&lt;b&gt;bold?&lt;/b&gt;")
        val typed = "1. not a list, # not a heading, - not a bullet, > not a quote, <b>, a_b, [x](y), *star*, ~tilde~, `tick`, \\"
        val lineStarts = listOf("# not a heading", "1. not a list", "- not a bullet", "+ not a bullet", "---", "a\n===", "| a |\n|---|")
        (lineStarts + typed).forEach { text ->
            val document = MarkdownDocument(listOf(Paragraph(listOf(Text(text)))))
            assertEquals(document, MarkdownParser.parse(MarkdownWriter.write(document)), "typed ${text.replace("\n", "\\n")}")
        }
    }

    @Test
    fun typedLeadingSpacesNeverMakeAListAHeadingOrCode() {
        listOf("  - milk", "   # x", "    code", "a\n  - b").forEach { text ->
            val markdown = MarkdownWriter.write(MarkdownDocument(listOf(Paragraph(listOf(Text(text))))))
            assertEquals(Paragraph::class, MarkdownParser.parse(markdown).blocks.single()::class, "typed ${text.replace("\n", "\\n")}")
        }
    }

    @Test
    fun aListWhoseFirstItemLostItsParentKeepsEveryItem() {
        val document =
            MarkdownDocument(
                listOf(
                    Paragraph(listOf(Text("a"))),
                    ListItem(ordered = false, depth = 1, content = listOf(Text("b"))),
                    ListItem(ordered = false, depth = 2, content = listOf(Text("c"))),
                ),
            )
        assertEquals("a\n\n- b\n  - c", MarkdownWriter.write(document))
    }

    @Test
    fun emptyParagraphsAsTiptapWritesThem() {
        assertRoundTrips("a\n\n\n\nb", "a\n\n\n\n&nbsp;\n\nb", "\n\na", "a\n\n")
        assertEquals(
            listOf(Paragraph(listOf(Text("a"))), Paragraph(emptyList()), Paragraph(emptyList()), Paragraph(listOf(Text("b")))),
            MarkdownParser.parse("a\n\n\n\n&nbsp;\n\nb").blocks,
        )
        assertEquals("", MarkdownWriter.write(MarkdownDocument(listOf(Paragraph(emptyList())))))
        assertEquals(MarkdownDocument.Empty, MarkdownParser.parse(""))
    }

    @Test
    fun theWebsOwnOutput() {
        // Written by the web's Tiptap editor (@tiptap/markdown 3.35, the design-system's extension set).
        val web =
            "# Jan's birthday party\n\nSaturday 19 December, from 15:00. **Eight children** so far, *two* still to answer.\n\n" +
                "## Food\n\n- Pizza from Da Grasso, ordered for 16:00\n" +
                "- **Chocolate cake** from [Ola's recipe](https://example.invalid/recipes/cake)\n  - no nuts!\n" +
                "  - candles: 7 &amp; a \\*star\\*\n- Juice and water\n\n### Games\n\n1. Treasure hunt\n" +
                "2. The quiz  \nprizes from *the box*\n3. Cake\n   1. candles\n   2. song\n\n" +
                "> Back by six,  \n> please.\n>\n> — Anna\n\n\n\n" +
                "Address: [/notes/42](/notes/42) or [mail](mailto:gran@example.invalid)"
        assertRoundTrips(web)
        val blocks = MarkdownParser.parse(web).blocks
        assertEquals(Heading(1, listOf(Text("Jan's birthday party"))), blocks[0])
        assertEquals(
            ListItem(
                false,
                0,
                listOf(
                    Text("Chocolate cake", bold),
                    Text(" from "),
                    Text("Ola's recipe", MarkdownMarks(link = "https://example.invalid/recipes/cake")),
                ),
            ),
            blocks[4],
        )
        assertEquals(ListItem(false, 1, listOf(Text("candles: 7 & a *star*"))), blocks[6])
        assertEquals(ListItem(true, 0, listOf(Text("The quiz"), HardBreak, Text("prizes from "), Text("the box", italic))), blocks[10])
        assertEquals(
            Quote(listOf(Paragraph(listOf(Text("Back by six,"), HardBreak, Text("please."))), Paragraph(listOf(Text("— Anna"))))),
            blocks[14],
        )
        assertEquals(Paragraph(emptyList()), blocks[15])
    }

    @Test
    fun numberedListsKeepTheirStart() {
        val items = MarkdownParser.parse("3. a\n4. b\n   1. c").blocks
        assertEquals(
            listOf(ListItem(true, 0, listOf(Text("a")), 3), ListItem(true, 0, listOf(Text("b"))), ListItem(true, 1, listOf(Text("c")))),
            items,
        )
    }

    @Test
    fun unknownBlocksAreKeptAsTheyAre() {
        assertRoundTrips(
            "```js\nconst a = 1;\n\nconst b = 2;\n```",
            "Intro\n\n```\ncode\n```\n\nOutro",
            "| a | b |\n|---|---|\n| 1 | 2 |",
            "<div>x</div>",
            "a\n\n---\n\nb",
            "#### Four",
            "- [ ] task\n- [x] done",
            "- a\n\n  b",
            "> ```\n> code\n> ```",
            "    indented code",
            "[a][ref]\n\n[ref]: https://example.invalid",
        )
        assertEquals(listOf(Verbatim("```js\nx\n```")), MarkdownParser.parse("```js\nx\n```").blocks)
    }

    @Test
    fun unknownInlinesAreKeptAsTheyAre() {
        assertRoundTrips(
            "~~strike~~ and `code`",
            "an image ![i](x.png) here",
            "bare https://example.invalid/a_b link",
            "&copy; 2026",
            "[titled](/h \"title\")",
            "<https://example.invalid>",
            "**bold `code` bold**",
        )
        assertEquals(
            listOf(Literal("~~s~~"), Text(" and "), Literal("`c`", bold)),
            (MarkdownParser.parse("~~s~~ and **`c`**").blocks.single() as Paragraph).content,
        )
    }

    @Test
    fun crossingMarksNestCorrectly() {
        val content = listOf(Text("a"), Text("b", bold), Text("c", MarkdownMarks(bold = true, italic = true)), Text("d", italic))
        val markdown = MarkdownWriter.write(MarkdownDocument(listOf(Paragraph(content))))
        assertEquals("a**b*c***<em>d</em>", markdown)
        assertEquals(content, (MarkdownParser.parse(markdown).blocks.single() as Paragraph).content)
    }
}
