package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/** What a part of the new design stands on (docs/mobile-app/ui-guidelines.md, section 8). */
enum class DesignSurface {
    /** A [ScreenLayout]'s page. */
    Page,

    /** The [Dock] and the panel that opens from it. */
    Dock,
}

/**
 * The surface a part stands on, which decides its grey fill and its side padding, so no caller passes
 * them. Null on a screen not yet moved to the new design: the controls both designs share keep their old
 * look there. Once the last screen has moved, null goes with the old look.
 */
val LocalDesignSurface = staticCompositionLocalOf<DesignSurface?> { null }

/** A sheet of the old design, though what opens it stands in the new design's dock. It goes with the last old sheet. */
@Composable
internal fun OldDesign(content: @Composable () -> Unit) = CompositionLocalProvider(LocalDesignSurface provides null, content = content)

/** The looks the parts of the new design share, for the [LocalDesignSurface] they stand on. */
internal object DesignLook {
    /** Fields, chips, tiles and grey buttons. */
    val fill: Color
        @Composable get() = if (LocalDesignSurface.current == DesignSurface.Dock) NhaTheme.colors.fillDock else NhaTheme.colors.fill

    /** From the surface's side to its content. */
    val sidePadding: Dp
        @Composable get() = if (LocalDesignSurface.current == DesignSurface.Dock) NhaSpacing.space3 else NhaSpacing.space5

    /** The title of a main screen. */
    val screenTitle: TextStyle
        @Composable get() = NhaTheme.typography.pageTitle.copy(fontSize = NhaFontSize.text3xl)

    /** The title of a pushed screen and of the dock's panel. */
    val panelTitle: TextStyle
        @Composable get() = NhaTheme.typography.pageTitle.copy(fontSize = NhaFontSize.textPanel)

    /** The title of a row, and what a dock's button says. */
    val rowTitle: TextStyle
        @Composable get() = NhaTheme.typography.cardTitle.copy(fontWeight = NhaFontWeight.weightMedium)

    /** The title of a row read at arm's length, as in shopping mode. */
    val largeRowTitle: TextStyle
        @Composable get() = NhaTheme.typography.cardTitle.copy(fontSize = NhaFontSize.textXl, fontWeight = NhaFontWeight.weightMedium)

    /** A main screen's status line, a chip and a segment. */
    val status: TextStyle
        @Composable get() = NhaTheme.typography.bodySm.copy(fontSize = NhaFontSize.textStatus)
}
