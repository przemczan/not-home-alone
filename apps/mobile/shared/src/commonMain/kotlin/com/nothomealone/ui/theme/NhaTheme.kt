package com.nothomealone.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.text.font.FontFamily
import com.composeunstyled.theme.ColorScheme
import com.composeunstyled.theme.ColorSchemedThemeBuilder
import com.composeunstyled.theme.Theme
import com.composeunstyled.theme.buildThemeV2
import com.nothomealone.resources.Res
import com.nothomealone.resources.geist
import com.nothomealone.resources.geist_mono
import org.jetbrains.compose.resources.Font

/**
 * The app's theme: the colours, shadows and type of `Tokens.kt` in light or dark, provided through
 * Compose Unstyled's theme. Content reads them with [NhaTheme.colors], [NhaTheme.shadows] and
 * [NhaTheme.typography]; spacing, radii and motion are the token objects themselves ([NhaSpacing],
 * [NhaRadius], [NhaDuration], [NhaEasing]), and [NhaTheme.reducedMotion] says when to keep still.
 */
@Composable
fun NhaTheme(
    mode: ThemeMode = ThemeMode.Auto,
    content: @Composable () -> Unit,
) {
    val colorScheme = if (mode.isDark(isSystemInDarkTheme())) ColorScheme.Dark else ColorScheme.Light
    CompositionLocalProvider(LocalReducedMotion provides systemReducedMotion()) {
        nhaTheme(colorScheme, content)
    }
}

/** What [NhaTheme] provides, read inside it. */
object NhaTheme {
    val colors: NhaColors
        @Composable get() = Theme.get()

    val shadows: NhaShadows
        @Composable get() = Theme.get()

    val typography: NhaTypography
        @Composable get() = Theme.get()

    /** Whether the system asks for reduced motion ([LocalReducedMotion]). */
    val reducedMotion: Boolean
        @Composable get() = LocalReducedMotion.current
}

private val nhaTheme =
    buildThemeV2 {
        name = "NotHomeAlone"
        val typography = nhaTypography(sans = geistFamily(), mono = geistMonoFamily())
        provide(typography)
        defaultTextStyle = typography.body
        colorScheme(ColorScheme.Light) { provideColors(LightColors, LightShadows) }
        colorScheme(ColorScheme.Dark) { provideColors(DarkColors, DarkShadows) }
    }

private fun ColorSchemedThemeBuilder.provideColors(
    colors: NhaColors,
    shadows: NhaShadows,
) {
    provide(colors)
    provide(shadows)
    defaultContentColor = colors.foreground
    defaultTextSelectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo)
}

// Geist is one variable font per family; each weight the type roles use reads its own instance of it.
@Composable
private fun geistFamily(): FontFamily =
    FontFamily(
        Font(Res.font.geist, NhaFontWeight.weightRegular),
        Font(Res.font.geist, NhaFontWeight.weightMedium),
        Font(Res.font.geist, NhaFontWeight.weightSemibold),
    )

@Composable
private fun geistMonoFamily(): FontFamily =
    FontFamily(
        Font(Res.font.geist_mono, NhaFontWeight.weightRegular),
        Font(Res.font.geist_mono, NhaFontWeight.weightMedium),
        Font(Res.font.geist_mono, NhaFontWeight.weightSemibold),
    )
