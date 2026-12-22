package com.nothomealone.profile

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_time_zone_no_match
import com.nothomealone.resources.accounts_profile_mobile_time_zone_search
import com.nothomealone.resources.accounts_profile_time_zone_family_named
import com.nothomealone.resources.accounts_profile_time_zone_label
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/** How many zones show at once: of all the phone knows, typing leaves the few that are meant. */
private const val ZONES_SHOWN = 20

/**
 * Picks an IANA time zone in the dock's panel over the form that opened it: the family's, the phone's and [timeZone]
 * itself, the one set now, then, as the dock's field is typed in, every zone the phone knows whose name matches. A
 * tap answers through [onPick].
 */
@Composable
fun timeZonePanel(
    key: Any,
    timeZone: String,
    familyTimeZone: String,
    onPick: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val input = rememberTextFieldState()
    val query = input.text.toString().trim()
    val zones = remember { TimeZone.availableZoneIds.sorted() }
    val shown =
        remember(query, timeZone, familyTimeZone) {
            if (query.isEmpty()) {
                listOf(familyTimeZone, timeZone, deviceTimeZone().id).distinct()
            } else {
                zones
                    .asSequence()
                    .filter { matchesZone(it, query) }
                    .take(ZONES_SHOWN)
                    .toList()
            }
        }
    val title = stringResource(Res.string.accounts_profile_time_zone_label)
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = {
            DockFieldRow(state = input, placeholder = stringResource(Res.string.accounts_profile_mobile_time_zone_search))
        },
    ) {
        PanelTitle(title)
        shown.forEach { zone ->
            PickRow(
                text =
                    if (zone == familyTimeZone) stringResource(Res.string.accounts_profile_time_zone_family_named, zone) else zone,
                picked = zone == timeZone,
                onPick = { onPick(zone) },
            )
        }
        if (shown.isEmpty()) PanelText(stringResource(Res.string.accounts_profile_mobile_time_zone_no_match, query))
    }
}
