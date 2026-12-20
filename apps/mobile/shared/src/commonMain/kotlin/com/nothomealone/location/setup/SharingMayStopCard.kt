package com.nothomealone.location.setup

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_phone_may_stop_body
import com.nothomealone.resources.location_phone_may_stop_fix
import com.nothomealone.resources.location_phone_may_stop_title
import com.nothomealone.resources.location_phone_setup_background_allow_all_the_time
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * "Sharing may stop" (design 6.5, assumption 17) at the top of the Sharing tab: the card naming each thing the
 * phone lacks for sharing in the background, with its Fix, as [SharingMayStopBanner] says it over the map. It
 * draws nothing while nothing is missing, or while the member doesn't share.
 */
@Composable
fun SharingMayStopCard(viewModel: SharingMayStopViewModel = koinViewModel(key = MAY_STOP_KEY)) {
    val missing by viewModel.missing.collectAsStateWithLifecycle()
    RecheckOnResume(viewModel)
    if (missing.isNotEmpty()) {
        SharingMayStopCardContent(missing = missing, backgroundOption = viewModel.backgroundOption, onFix = viewModel::onFix)
    }
}

/**
 * The card: why sharing may stop, then a row for each of [missing] with its Fix. The background row names the option
 * to choose as Android does ([backgroundOption]), or as the app does where Android doesn't say.
 */
@Composable
internal fun SharingMayStopCardContent(
    missing: List<MissingSetting>,
    backgroundOption: String?,
    onFix: (MissingSetting) -> Unit,
) {
    val option = backgroundOption ?: stringResource(Res.string.location_phone_setup_background_allow_all_the_time)
    val fix = stringResource(Res.string.location_phone_may_stop_fix)
    Card(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4)
                .testTag("location-may-stop-card"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).semantics(mergeDescendants = true) {},
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            WarningIcon(Res.drawable.ic_triangle_alert)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                Text(
                    text = stringResource(Res.string.location_phone_may_stop_title),
                    style = NhaTheme.typography.cardTitle,
                    color = NhaTheme.colors.foreground,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = stringResource(Res.string.location_phone_may_stop_body),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
        }
        missing.forEach { setting ->
            val texts = missingSettingTexts.getValue(setting)
            ListRow(
                title = stringResource(texts.title),
                supportingText = stringResource(texts.hint, option),
                leading = { WarningIcon(texts.icon) },
                trailing = { Button(text = fix, onClick = { onFix(setting) }, variant = ButtonVariant.Secondary) },
                modifier = Modifier.testTag("location-may-stop-${setting.name}"),
            )
        }
    }
}

/** The design's warning `.state-ic`: [icon] on the warning tint. */
@Composable
private fun WarningIcon(icon: DrawableResource) {
    Box(
        modifier = Modifier.size(NhaSpacing.space10).background(NhaTheme.colors.warningSubtle, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.warningForeground)
    }
}
