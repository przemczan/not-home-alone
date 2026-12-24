package com.nothomealone.ui.components

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * A sentence among a screen's rows, such as what a setting does or that a day has nothing planned. [written] by a member,
 * such as a document's note, it is as dark as the rows.
 */
@Composable
fun ScreenText(
    text: String,
    modifier: Modifier = Modifier,
    written: Boolean = false,
) {
    Text(
        text = text,
        style = NhaTheme.typography.body,
        color = if (written) NhaTheme.colors.foreground else NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space2, bottom = NhaSpacing.space3Point5),
    )
}

/** A smaller note under a screen's rows, such as where their values can be changed for one event. */
@Composable
fun ScreenHint(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space3),
    )
}
