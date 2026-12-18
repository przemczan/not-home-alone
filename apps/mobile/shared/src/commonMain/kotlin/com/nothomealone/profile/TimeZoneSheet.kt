package com.nothomealone.profile

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_time_zone_no_match
import com.nothomealone.resources.accounts_profile_mobile_time_zone_search
import com.nothomealone.resources.accounts_profile_time_zone_family_named
import com.nothomealone.resources.accounts_profile_time_zone_label
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_search
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/**
 * The time zones, full height: the family's zone first, then a search over every IANA zone the phone
 * knows. Choosing one saves it and closes. [firstRowTitle] names the first row instead, such as the phone's
 * own zone on Settings › Family; choosing it answers null as the family's row does.
 */
@Composable
internal fun TimeZoneSheet(
    state: BottomSheetState,
    timeZone: String?,
    familyTimeZone: String,
    onTimeZoneChosen: (String?) -> Unit,
    firstRowTitle: String? = null,
) {
    val scope = rememberCoroutineScope()
    val zones = remember { TimeZone.availableZoneIds.sorted() }

    fun choose(zone: String?) {
        if (zone != timeZone) onTimeZoneChosen(zone)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {},
        title = stringResource(Res.string.accounts_profile_time_zone_label),
        scrollContent = false,
    ) {
        val query = rememberTextFieldState()
        val matches by remember(zones) { derivedStateOf { zones.filter { matchesZone(it, query.text.toString()) } } }
        val search = stringResource(Res.string.accounts_profile_mobile_time_zone_search)
        ZoneRow(
            title = firstRowTitle ?: stringResource(Res.string.accounts_profile_time_zone_family_named, familyTimeZone),
            selected = timeZone == null,
            onClick = { choose(null) },
        )
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2)) {
            Input(state = query, placeholder = search, contentDescription = search, leadingIcon = Res.drawable.ic_search)
        }
        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
            items(matches, key = { it }) { zone ->
                ZoneRow(title = zone, selected = zone == timeZone, onClick = { choose(zone) })
            }
            if (matches.isEmpty()) {
                item(key = NO_MATCH_KEY) {
                    Text(
                        text = stringResource(Res.string.accounts_profile_mobile_time_zone_no_match, query.text.toString()),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space4),
                    )
                }
            }
        }
    }
}

@Composable
private fun ZoneRow(
    title: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    ListRow(
        title = title,
        selected = selected,
        trailing =
            if (selected) {
                {
                    Icon(
                        icon = Res.drawable.ic_check,
                        contentDescription = null,
                        size = NhaSpacing.space5,
                        tint = NhaTheme.colors.foreground,
                    )
                }
            } else {
                null
            },
        onClick = onClick,
    )
}

/** Whether [zone] holds [query], whatever the case, a space matching the zone's underscores. */
internal fun matchesZone(
    zone: String,
    query: String,
): Boolean {
    val wanted = query.trim().replace('_', ' ')
    return wanted.isEmpty() || zone.replace('_', ' ').contains(wanted, ignoreCase = true)
}

private const val NO_MATCH_KEY = "no-match"
