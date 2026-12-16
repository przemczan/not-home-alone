package com.nothomealone.ui.catalogue

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode

/**
 * The page a component's samples sit on, in its preview, its screenshot test and the catalogue:
 * the theme's page background with the page's padding.
 */
@Composable
internal fun ComponentPreview(
    mode: ThemeMode = ThemeMode.Light,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    NhaTheme(mode) {
        Column(
            modifier = modifier.background(NhaTheme.colors.background).padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            content = content,
        )
    }
}
