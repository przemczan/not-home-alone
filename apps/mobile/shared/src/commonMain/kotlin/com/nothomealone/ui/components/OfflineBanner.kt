package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.resources.mobile_catalogue_offline_banner_text
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The one banner that says the app is offline, on Foundation, the width of the screen under the top
 * bar (docs/mobile-app/decisions/0017): a Wi-Fi-off icon and the caller's [text], such as
 * "Offline · since 08:30", on the warning tint with a hairline below. While [sending] what waited offline,
 * such as "Sending 3 changes…", a spinner stands in for the icon. At least 48 dp high; the text wraps. It
 * is a polite live region, so TalkBack announces it when it appears.
 */
@Composable
fun OfflineBanner(
    text: String,
    modifier: Modifier = Modifier,
    sending: Boolean = false,
) {
    val colors = NhaTheme.colors
    val hairline = colors.warningBorder
    Row(
        modifier =
            modifier
                .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }
                .heightIn(min = NhaSpacing.space12)
                .background(colors.warningSubtle)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (sending) {
            Spinner(size = SpinnerSize.Small, contentDescription = null)
        } else {
            Icon(icon = Res.drawable.ic_wifi_off, contentDescription = null, size = NhaSpacing.space5, tint = colors.warningForeground)
        }
        Text(text = text, style = NhaTheme.typography.caption, color = colors.warningForeground, modifier = Modifier.weight(1f))
    }
}

/** The banner as it shows under a top bar while offline. */
@Composable
internal fun OfflineBannerSamples() {
    OfflineBanner(text = stringResource(Res.string.mobile_catalogue_offline_banner_text), modifier = Modifier.fillMaxWidth())
}

@Preview
@Composable
private fun OfflineBannerPreview() {
    ComponentPreview { OfflineBannerSamples() }
}
