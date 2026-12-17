package com.nothomealone.notes.markdown

import kotlin.test.Test
import kotlin.test.assertEquals

/** The web's cases (design-system MarkdownEditor.test.tsx), for the ported rules. */
class LinkAddressTest {
    @Test
    fun allowsOnlyHttpMailtoAndRelativeAddresses() {
        mapOf(
            "https://example.invalid" to true,
            "http://example.invalid" to true,
            "mailto:gran@example.invalid" to true,
            "/notes/1" to true,
            "#top" to true,
            "javascript:alert(1)" to false,
            "JavaScript:alert(1)" to false,
            "java\tscript:alert(1)" to false,
            "data:text/html,<script>" to false,
            "" to false,
        ).forEach { (address, allowed) -> assertEquals(allowed, isAllowedLinkAddress(address), address) }
    }

    @Test
    fun normalisesWhatTheMemberTyped() {
        mapOf(
            " example.com " to "https://example.com",
            "https://example.com" to "https://example.com",
            "mailto:a@b.c" to "mailto:a@b.c",
            "/notes/1" to "/notes/1",
            "./a" to "./a",
            "../a" to "../a",
            "#top" to "#top",
            "?q=1" to "?q=1",
            "" to "",
        ).forEach { (typed, stored) -> assertEquals(stored, normaliseLinkAddress(typed), typed) }
    }
}
