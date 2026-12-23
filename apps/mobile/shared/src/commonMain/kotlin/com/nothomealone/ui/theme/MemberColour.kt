package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import kotlin.math.roundToInt

/** The member colour [name] stands for in the current theme, by [memberColourOf]. */
@Composable
fun memberColor(name: String?): NhaMemberColor = memberColourOf(name, NhaTheme.colors)

/**
 * The member colour [colour] stands for in the theme of [colors]: one of the eight by name, such as `teal`, or
 * a colour the member picked, as `#rrggbb`, with its tint and text tone mixed from it
 * ([customMemberColour]). Teal for anything else, such as a member without a colour yet.
 */
fun memberColourOf(
    colour: String?,
    colors: NhaColors,
): NhaMemberColor {
    val members = colors.members
    return when (colour) {
        "red" -> members.red
        "orange" -> members.orange
        "yellow" -> members.yellow
        "green" -> members.green
        "teal" -> members.teal
        "blue" -> members.blue
        "violet" -> members.violet
        "pink" -> members.pink
        else -> colour?.let(Rgb::parse)?.let { customMemberColour(it, colors.card, dark = colors.card.luminance() < HALF) } ?: members.teal
    }
}

/**
 * A colour a member picked, as design-system spec › Member colours mixes it, the same on the web: it is the
 * strong tone; the tint is 12% of it on [card] (25% in the [dark] theme), and the text tone 40% of it on
 * black (on white in the dark theme). A picked colour carries no contrast guarantee.
 */
fun customMemberColour(
    picked: Rgb,
    card: Color,
    dark: Boolean,
): NhaMemberColor =
    NhaMemberColor(
        color = picked.toColor(),
        subtle = picked.mixedOver(card.toRgb(), if (dark) DARK_TINT else LIGHT_TINT).toColor(),
        foreground = picked.mixedOver(if (dark) Rgb.White else Rgb.Black, TEXT_TONE).toColor(),
    )

/** As a Compose colour, opaque. */
fun Rgb.toColor(): Color = Color(red, green, blue)

/** The colour's sRGB channels, its alpha left out. */
fun Color.toRgb(): Rgb = Rgb(channel(red), channel(green), channel(blue))

private fun channel(part: Float): Int = (part * MAX_CHANNEL).roundToInt()

private const val MAX_CHANNEL = 255
private const val HALF = 0.5f
private const val LIGHT_TINT = 0.12f
private const val DARK_TINT = 0.25f
private const val TEXT_TONE = 0.4f
