package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.em
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_ellipsis_vertical
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.mobile_catalogue_top_bar_calendar
import com.nothomealone.resources.mobile_catalogue_top_bar_more
import com.nothomealone.resources.mobile_catalogue_top_bar_search
import com.nothomealone.resources.mobile_catalogue_top_bar_shared
import com.nothomealone.resources.mobile_catalogue_top_bar_shopping
import com.nothomealone.resources.mobile_catalogue_top_bar_weekly_shop
import com.nothomealone.resources.mobile_components_top_bar_back
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaLineHeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The bar at the top of a screen, on Foundation: the card colour with a hairline below, an optional
 * [navigation] control such as [TopBarBackButton], the [title] and the [actions] at its end, as
 * IconButtons. The title is 20 sp, or 18 sp with a [subtitle] below it; both stay on one line and end
 * with an ellipsis, and screen readers treat the title as the screen's heading. The row is at least
 * 56 dp and grows with the font scale.
 *
 * The bar pads [windowInsets] itself, the status bar and the sides by default, so screens draw edge
 * to edge and the card colour runs up under the status bar.
 */
@Composable
fun TopBar(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    navigation: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    windowInsets: WindowInsets = WindowInsets.statusBars.union(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)),
) {
    val colors = NhaTheme.colors
    val hairline = colors.border
    Row(
        modifier =
            modifier
                .background(colors.card)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.windowInsetsPadding(windowInsets)
                .heightIn(min = NhaSpacing.topbarHeight)
                // Room above and below the title, so a title grown with the font scale doesn't touch the edges.
                .padding(horizontal = NhaSpacing.space1, vertical = NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        navigation?.invoke()
        TopBarTitle(
            title = title,
            subtitle = subtitle,
            modifier =
                Modifier
                    .weight(1f)
                    .padding(start = if (navigation == null) NhaSpacing.space3 else NhaSpacing.space1, end = NhaSpacing.space2),
        )
        actions()
    }
}

@Composable
private fun TopBarTitle(
    title: String,
    subtitle: String?,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val titleSize = if (subtitle == null) NhaFontSize.textXl else NhaFontSize.textLg
    Column(modifier = modifier) {
        Text(
            text = title,
            style = typography.pageTitle.copy(fontSize = titleSize, lineHeight = NhaLineHeight.leadingSnug.em),
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        if (subtitle != null) {
            Text(
                text = subtitle,
                style = typography.bodySm.copy(lineHeight = NhaLineHeight.leadingSnug.em),
                color = colors.mutedForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** The back arrow at the start of a pushed screen's [TopBar]; it does the same as the system's back. */
@Composable
fun TopBarBackButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    IconButton(
        icon = Res.drawable.ic_arrow_left,
        contentDescription = stringResource(Res.string.mobile_components_top_bar_back),
        onClick = onClick,
        modifier = modifier,
    )
}

/** A tab root's bar, a pushed screen's bar with a second line and an action, and a bar with two actions. */
@Composable
internal fun TopBarSamples() {
    val search = stringResource(Res.string.mobile_catalogue_top_bar_search)
    val more = stringResource(Res.string.mobile_catalogue_top_bar_more)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        TopBar(title = stringResource(Res.string.mobile_catalogue_top_bar_shopping), modifier = Modifier.fillMaxWidth())
        TopBar(
            title = stringResource(Res.string.mobile_catalogue_top_bar_weekly_shop),
            subtitle = stringResource(Res.string.mobile_catalogue_top_bar_shared),
            navigation = { TopBarBackButton(onClick = {}) },
            actions = { IconButton(Res.drawable.ic_ellipsis_vertical, more, onClick = {}) },
            modifier = Modifier.fillMaxWidth(),
        )
        TopBar(
            title = stringResource(Res.string.mobile_catalogue_top_bar_calendar),
            actions = {
                IconButton(Res.drawable.ic_search, search, onClick = {})
                IconButton(Res.drawable.ic_ellipsis_vertical, more, onClick = {})
            },
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Preview
@Composable
private fun TopBarPreview() {
    ComponentPreview { TopBarSamples() }
}
