package com.nothomealone.ui.theme

import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ColourSpaceTest {
    @Test
    fun aCodeParsesInEitherCaseAndWritesInLowercase() {
        assertEquals(Rgb(58, 123, 213), Rgb.parse("#3a7bd5"))
        assertEquals(Rgb(58, 123, 213), Rgb.parse("#3A7BD5"))
        assertEquals("#3a7bd5", Rgb(58, 123, 213).toHex())
        assertEquals("#00000f", Rgb(0, 0, 15).toHex())
    }

    @Test
    fun anythingButHashAndSixHexDigitsIsNoCode() {
        listOf("3a7bd5", "#3a7bd", "#3a7bd55", "#3a7bg5", "#+a7bd5", "#-a7bd5", "", "#", "teal").forEach {
            assertNull(Rgb.parse(it), it)
        }
    }

    @Test
    fun aTypedCodeIsNormalisedOrRefused() {
        assertEquals("#3a7bd5", normaliseHexColour("#3A7BD5"))
        assertEquals("#3a7bd5", normaliseHexColour(" 3a7bd5 "))
        assertNull(normaliseHexColour("#3a7bd"))
        assertNull(normaliseHexColour("blue"))
    }

    @Test
    fun theHuesOfThePrimariesAndTheirMixes() {
        assertHsv(Hsv(0f, 1f, 1f), Rgb(255, 0, 0).toHsv())
        assertHsv(Hsv(60f, 1f, 1f), Rgb(255, 255, 0).toHsv())
        assertHsv(Hsv(120f, 1f, 1f), Rgb(0, 255, 0).toHsv())
        assertHsv(Hsv(240f, 1f, 1f), Rgb(0, 0, 255).toHsv())
        assertHsv(Hsv(300f, 1f, 1f), Rgb(255, 0, 255).toHsv())
        assertHsv(Hsv(0f, 0f, 0.5f), Rgb(128, 128, 128).toHsv(), tolerance = 0.01f)
        assertHsv(Hsv(0f, 0f, 0f), Rgb.Black.toHsv())
    }

    @Test
    fun hsvTurnsIntoTheSameChannels() {
        assertEquals(Rgb(255, 0, 0), Hsv(0f, 1f, 1f).toRgb())
        assertEquals(Rgb(255, 0, 0), Hsv(360f, 1f, 1f).toRgb())
        assertEquals(Rgb(0, 255, 255), Hsv(180f, 1f, 1f).toRgb())
        assertEquals(Rgb.White, Hsv(200f, 0f, 1f).toRgb())
        assertEquals(Rgb.Black, Hsv(200f, 1f, 0f).toRgb())
    }

    @Test
    fun everyCodeRoundTripsThroughHsv() {
        for (red in 0..255 step 15) {
            for (green in 0..255 step 17) {
                for (blue in 0..255 step 51) {
                    val rgb = Rgb(red, green, blue)
                    assertEquals(rgb, rgb.toHsv().toRgb())
                }
            }
        }
        assertEquals(Rgb(58, 123, 213), Rgb(58, 123, 213).toHsv().toRgb())
    }

    @Test
    fun mixingInterpolatesEachChannelAndRounds() {
        val picked = Rgb(58, 123, 213)
        assertEquals("#e7effa", picked.mixedOver(Rgb.White, 0.12f).toHex())
        assertEquals("#173155", picked.mixedOver(Rgb.Black, 0.4f).toHex())
        assertEquals(picked, picked.mixedOver(Rgb.Black, 1f))
        assertEquals(Rgb.Black, picked.mixedOver(Rgb.Black, 0f))
    }

    private fun assertHsv(
        expected: Hsv,
        actual: Hsv,
        tolerance: Float = 0.001f,
    ) {
        assertTrue(
            abs(expected.hue - actual.hue) <= tolerance &&
                abs(expected.saturation - actual.saturation) <= tolerance &&
                abs(expected.value - actual.value) <= tolerance,
            "Expected $expected, got $actual",
        )
    }
}
