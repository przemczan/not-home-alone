package com.nothomealone.location.setup

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_phone_may_stop_banner_title
import com.nothomealone.resources.location_phone_may_stop_fix
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * "Sharing may stop" (design 6.5, assumption 17): the banner at the top of the Map tab when the phone lacks
 * something sharing in the background needs, naming the worst with its Fix. It draws nothing while nothing is
 * missing, or while the member doesn't share.
 */
@Composable
fun SharingMayStopBanner(viewModel: SharingMayStopViewModel = koinViewModel(key = MAY_STOP_KEY)) {
    val missing by viewModel.missing.collectAsStateWithLifecycle()
    RecheckOnResume(viewModel)
    missing.firstOrNull()?.let { worst -> SharingMayStopBannerContent(worst, onFix = viewModel::onFix) }
}

/** The banner naming [worst], on the warning tint with a hairline below, as the offline banner is drawn. */
@Composable
internal fun SharingMayStopBannerContent(
    worst: MissingSetting,
    onFix: (MissingSetting) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val hairline = colors.warningBorder
    val title = stringResource(Res.string.location_phone_may_stop_banner_title)
    val reason = stringResource(missingSettingTexts.getValue(worst).banner)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .testTag("location-may-stop-banner")
                .heightIn(min = NhaSpacing.space12)
                .background(colors.warningSubtle)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.padding(start = NhaSpacing.space4, end = NhaSpacing.space2, top = NhaSpacing.space1, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_triangle_alert, contentDescription = null, size = NhaSpacing.space5, tint = colors.warningForeground)
        Text(
            text =
                buildAnnotatedString {
                    withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(title) }
                    append(" ")
                    append(reason)
                },
            style = NhaTheme.typography.bodySm,
            color = colors.warningForeground,
            modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
        )
        Button(text = stringResource(Res.string.location_phone_may_stop_fix), onClick = { onFix(worst) }, variant = ButtonVariant.Ghost)
    }
}

/** Reads the phone again each time the app comes back: the member changes these in Android's settings. */
@Composable
internal fun RecheckOnResume(viewModel: SharingMayStopViewModel) {
    LifecycleResumeEffect(viewModel) {
        viewModel.recheck()
        onPauseOrDispose {}
    }
}

/** The banner and the card share one ViewModel in Location's screen. */
internal const val MAY_STOP_KEY = "location-may-stop"
