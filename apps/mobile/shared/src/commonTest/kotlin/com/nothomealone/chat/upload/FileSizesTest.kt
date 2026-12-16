package com.nothomealone.chat.upload

import kotlin.test.Test
import kotlin.test.assertEquals

class FileSizesTest {
    @Test
    fun writesBytesInTheLargestUnitUnderTheirSize() {
        assertEquals("0 B", formatBytes(0, "en"))
        assertEquals("1023 B", formatBytes(1023, "en"))
        assertEquals("1 KB", formatBytes(1024, "en"))
        assertEquals("1.5 KB", formatBytes(1536, "en"))
        assertEquals("3.1 MB", formatBytes(3_250_586, "en"))
        assertEquals("38 MB", formatBytes(38L * 1024 * 1024, "en"))
        assertEquals("2.5 GB", formatBytes(5L * 1024 * 1024 * 1024 / 2, "en"))
    }

    @Test
    fun writesPolishWithADecimalComma() {
        assertEquals("2,9 MB", formatBytes(3_040_870, "pl"))
        assertEquals("100 MB", formatBytes(100L * 1024 * 1024, "pl"))
    }
}
