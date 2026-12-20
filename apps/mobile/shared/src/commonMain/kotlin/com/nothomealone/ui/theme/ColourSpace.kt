package com.nothomealone.ui.theme

import kotlin.math.abs
import kotlin.math.roundToInt

/*
 * Colours as the custom member colour and its picker work with them: sRGB channels, `#rrggbb` text and hue,
 * saturation and value. Pure Kotlin, without Compose, so the maths is tested on its own.
 */

/** A colour by its sRGB channels, each 0 to 255. */
data class Rgb(
    val red: Int,
    val green: Int,
    val blue: Int,
) {
    init {
        require(red in CHANNEL && green in CHANNEL && blue in CHANNEL) { "Channels go from 0 to 255" }
    }

    /** As `#rrggbb` in lowercase, as the API stores a custom member colour. */
    fun toHex(): String = "#" + listOf(red, green, blue).joinToString("") { it.toString(HEX_RADIX).padStart(2, '0') }

    /**
     * [amount] of this colour mixed over [base], from 0 ([base]) to 1 (this colour): each channel interpolated
     * in sRGB and rounded, as the web's `color-mix(in srgb, …)` does.
     */
    fun mixedOver(
        base: Rgb,
        amount: Float,
    ): Rgb {
        fun mix(
            channel: Int,
            under: Int,
        ): Int = (channel * amount + under * (1 - amount)).roundToInt().coerceIn(CHANNEL)
        return Rgb(mix(red, base.red), mix(green, base.green), mix(blue, base.blue))
    }

    /** The same colour by hue, saturation and value; a grey has hue 0. */
    fun toHsv(): Hsv {
        val r = red / MAX_CHANNEL
        val g = green / MAX_CHANNEL
        val b = blue / MAX_CHANNEL
        val max = maxOf(r, g, b)
        val delta = max - minOf(r, g, b)
        val sector =
            when {
                delta == 0f -> 0f
                max == r -> ((g - b) / delta).mod(SECTORS)
                max == g -> (b - r) / delta + 2
                else -> (r - g) / delta + 4
            }
        return Hsv(hue = sector * SECTOR_DEGREES, saturation = if (max == 0f) 0f else delta / max, value = max)
    }

    companion object {
        val Black: Rgb = Rgb(0, 0, 0)
        val White: Rgb = Rgb(MAX_CHANNEL.toInt(), MAX_CHANNEL.toInt(), MAX_CHANNEL.toInt())

        /** The colour [hex] stands for: `#` and six hex digits, in either case; null for anything else. */
        fun parse(hex: String): Rgb? {
            if (hex.length != HEX_LENGTH || hex[0] != '#') return null
            // Checked by hand: toIntOrNull would take a sign, and digits of other scripts.
            if (!hex.drop(1).all { it in '0'..'9' || it.lowercaseChar() in 'a'..'f' }) return null
            val value = hex.drop(1).toInt(HEX_RADIX)
            return Rgb(value shr 16 and BYTE, value shr 8 and BYTE, value and BYTE)
        }
    }
}

/** A colour by its hue (0 up to 360 degrees), saturation and value (each 0 to 1), as the colour picker moves it. */
data class Hsv(
    val hue: Float,
    val saturation: Float,
    val value: Float,
) {
    /** The same colour by its sRGB channels, each rounded. */
    fun toRgb(): Rgb {
        val chroma = value * saturation
        val sector = hue.mod(FULL_TURN) / SECTOR_DEGREES
        val second = chroma * (1 - abs(sector.mod(2f) - 1))
        val (r, g, b) =
            when (sector.toInt()) {
                0 -> Triple(chroma, second, 0f)
                1 -> Triple(second, chroma, 0f)
                2 -> Triple(0f, chroma, second)
                3 -> Triple(0f, second, chroma)
                4 -> Triple(second, 0f, chroma)
                else -> Triple(chroma, 0f, second)
            }
        val lift = value - chroma

        fun channel(part: Float): Int = ((part + lift) * MAX_CHANNEL).roundToInt().coerceIn(CHANNEL)
        return Rgb(channel(r), channel(g), channel(b))
    }
}

/**
 * A colour code as typed, such as `#3A7BD5` or `3a7bd5`, as `#rrggbb` in lowercase; spaces around it and a
 * missing `#` are forgiven. Null when it isn't six hex digits.
 */
fun normaliseHexColour(text: String): String? = Rgb.parse("#" + text.trim().removePrefix("#"))?.toHex()

private val CHANNEL = 0..255
private const val MAX_CHANNEL = 255f
private const val BYTE = 0xFF
private const val HEX_RADIX = 16
private const val HEX_LENGTH = 7
private const val FULL_TURN = 360f
private const val SECTORS = 6f
private const val SECTOR_DEGREES = FULL_TURN / SECTORS
