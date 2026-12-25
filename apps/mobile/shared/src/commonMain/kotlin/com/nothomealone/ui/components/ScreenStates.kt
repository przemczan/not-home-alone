package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_status_could_not_load
import com.nothomealone.resources.mobile_components_status_could_not_refresh
import com.nothomealone.resources.mobile_components_status_offline
import com.nothomealone.resources.mobile_components_status_offline_as_of
import com.nothomealone.resources.mobile_components_status_to_send
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The status line offline: what waits to be sent ([toSend] changes), else when the cached content is from ([asOf], a time). */
@Composable
fun offlineStatus(
    asOf: String? = null,
    toSend: Int = 0,
): ScreenStatus =
    ScreenStatus(
        text =
            when {
                toSend > 0 -> pluralStringResource(Res.plurals.mobile_components_status_to_send, toSend, toSend)
                asOf != null -> stringResource(Res.string.mobile_components_status_offline_as_of, asOf)
                else -> stringResource(Res.string.mobile_components_status_offline)
            },
        dot = StatusDot.Warning,
    )

/** The status line when a screen couldn't load: over cached content, when that is from ([asOf], a time). */
@Composable
fun couldNotLoadStatus(asOf: String? = null): ScreenStatus =
    ScreenStatus(
        text =
            if (asOf != null) {
                stringResource(Res.string.mobile_components_status_could_not_refresh, asOf)
            } else {
                stringResource(Res.string.mobile_components_status_could_not_load)
            },
        dot = StatusDot.Warning,
    )

/**
 * What fills a list with nothing in it: an [icon], a [title] and one sentence that points at the dock, where the
 * first one is added. A list that couldn't load and has nothing cached uses it too, with a [DockTryAgainRow] in the dock.
 * In a panel, which is only as high as what it holds, it takes less [roomAbove].
 */
@Composable
fun EmptyMessage(
    icon: DrawableResource,
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    roomAbove: Dp = NhaSpacing.space24,
) = EmptyMessage(title = title, text = text, modifier = modifier, roomAbove = roomAbove) {
    Box(
        modifier = Modifier.size(NhaSpacing.space18).background(DesignLook.fill, RoundedCornerShape(NhaRadius.xl)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space8, tint = NhaTheme.colors.foreground)
    }
}

/** An [EmptyMessage] with a [picture] of its own over the words, such as the app's logo before signing in. */
@Composable
fun EmptyMessage(
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    roomAbove: Dp = NhaSpacing.space24,
    picture: @Composable () -> Unit,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space10, end = NhaSpacing.space10, top = roomAbove, bottom = NhaSpacing.space6),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Box(modifier = Modifier.padding(bottom = NhaSpacing.space3)) { picture() }
        Text(
            text = title,
            style = NhaTheme.typography.sectionTitle.copy(fontSize = NhaFontSize.textXl),
            color = NhaTheme.colors.foreground,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground, textAlign = TextAlign.Center)
    }
}

/** An [EmptyMessage] in the rows' place, clear of the dock by [padding]. It scrolls, so it can be pulled to refresh. */
@Composable
fun ScreenMessage(
    icon: DrawableResource,
    title: String,
    text: String,
    padding: PaddingValues,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        EmptyMessage(icon = icon, title = title, text = text)
    }
}
