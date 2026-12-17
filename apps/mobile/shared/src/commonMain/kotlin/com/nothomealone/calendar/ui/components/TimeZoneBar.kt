package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.calendar.view.ShownTimeZone
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_zone_show_family_time
import com.nothomealone.resources.calendar_zone_times_in
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The time-zone bar (design 10.3): while the phone's zone differs from the family's, "Show family time" with
 * "Times in {{zone}} time" under it, which switches the views' times to the family's zone and back. Nothing
 * otherwise.
 */
@Composable
fun TimeZoneBar(
    zone: ShownTimeZone,
    onFamilyTimeChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (!zone.differs) return
    val label = stringResource(Res.string.calendar_zone_show_family_time)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(
                    horizontal = NhaSpacing.space4,
                    vertical = NhaSpacing.space1,
                ).testTag("calendar-zone-bar"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = label, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
            Text(
                text = stringResource(Res.string.calendar_zone_times_in, zone.shownName),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
        }
        Switch(checked = zone.familyTime, onCheckedChange = onFamilyTimeChange, label = label, showLabel = false)
    }
}
