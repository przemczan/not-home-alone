package com.nothomealone.profile

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import com.nothomealone.calendar.view.zoneName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_time_zone_about
import com.nothomealone.resources.accounts_profile_mobile_time_zone_all
import com.nothomealone.resources.accounts_profile_mobile_time_zone_family
import com.nothomealone.resources.accounts_profile_mobile_time_zone_no_match
import com.nothomealone.resources.accounts_profile_mobile_time_zone_phone
import com.nothomealone.resources.accounts_profile_mobile_time_zone_search
import com.nothomealone.resources.accounts_profile_time_zone_label
import com.nothomealone.resources.common_settings_family_mobile_time_zone_about
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.text.isFoundBy
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.familyTimeZoneOf
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.clockText
import kotlinx.coroutines.flow.first
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** How many zones show at first, and more each time the list is scrolled near its end. */
private const val ZONES_AT_ONCE = 20

/**
 * Picks an IANA time zone in the dock's panel over the form that opened it, with the time in each at [now], answering
 * through [onPick]; [timeZone] is the one set.
 */
@Composable
fun timeZonePanel(
    key: Any,
    timeZone: String,
    familyTimeZone: String,
    now: Instant,
    onPick: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    zonesPanel(
        key = key,
        suggested = suggestedZones(timeZone, familyTimeZone, deviceTimeZone().id).distinctBy { it.zone }.map { it.copy(answer = it.zone) },
        picked = timeZone,
        onPick = { zone -> onPick(zone ?: familyTimeZone) },
        onClose = onClose,
        now = now,
    )

/** The member's own time zone, with the time in each at [clock]'s now; the family's is followed, so it answers null. */
@Composable
internal fun ownTimeZonePanel(
    profile: Profile,
    clock: ProfileClock,
    onTimeZoneChosen: (String?) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    zonesPanel(
        key = ProfilePanel.TimeZone,
        suggested = suggestedZones(profile.timeZone, profile.familyTimeZone, clock.zone.id),
        picked = profile.timeZone,
        onPick = { zone ->
            if (zone != profile.timeZone) onTimeZoneChosen(zone)
            onClose()
        },
        onClose = onClose,
        about = stringResource(Res.string.accounts_profile_mobile_time_zone_about),
        now = clock.now,
    )

/** The family's time zone, with the time in each at [clock]'s now, this phone's first: a pick is saved at once. */
@Composable
internal fun familyTimeZonePanel(
    key: Any,
    timeZone: String,
    clock: ProfileClock,
    onTimeZoneChosen: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    zonesPanel(
        key = key,
        suggested =
            listOfNotNull(
                phonesZone(clock.zone.id),
                SuggestedZone(timeZone, Res.drawable.ic_globe).takeIf { timeZone != clock.zone.id },
            ),
        picked = timeZone,
        onPick = { zone ->
            if (zone != null && zone != timeZone) onTimeZoneChosen(zone)
            onClose()
        },
        onClose = onClose,
        about = stringResource(Res.string.common_settings_family_mobile_time_zone_about),
        now = clock.now,
    )

/** A zone offered before all the others, by its [title] or, without one, its city. */
private data class SuggestedZone(
    val zone: String,
    val icon: DrawableResource,
    val title: StringResource? = null,
    /** What picking it answers: null for one that is followed. */
    val answer: String? = zone,
)

private fun phonesZone(zone: String) = SuggestedZone(zone, Res.drawable.ic_smartphone, Res.string.accounts_profile_mobile_time_zone_phone)

/** The family's, the phone's and, when it is neither, the one set now. */
private fun suggestedZones(
    timeZone: String?,
    familyTimeZone: String,
    phoneTimeZone: String,
): List<SuggestedZone> =
    listOfNotNull(
        SuggestedZone(familyTimeZone, Res.drawable.ic_house, Res.string.accounts_profile_mobile_time_zone_family, answer = null),
        phonesZone(phoneTimeZone),
        timeZone?.takeIf { it != phoneTimeZone }?.let { SuggestedZone(it, Res.drawable.ic_globe) },
    )

/**
 * The [suggested] zones, then every zone the phone knows by its city; typing in the dock's field leaves those whose
 * name matches. Each says what time it is there at [now].
 */
@Composable
private fun zonesPanel(
    key: Any,
    suggested: List<SuggestedZone>,
    picked: String?,
    onPick: (String?) -> Unit,
    onClose: () -> Unit,
    now: Instant,
    about: String? = null,
): DockPanel {
    val input = rememberTextFieldState()
    val query = input.text.toString().trim()
    val zones = remember { TimeZone.availableZoneIds.map(::Zone).sortedWith(compareBy({ !it.isPlace }, { it.city.lowercase() })) }
    val sharedCities = remember(zones) { zones.groupBy { it.city }.filterValues { it.size > 1 }.keys }
    val found = remember(zones, query) { zones.filter { matchesZone(it.id, query) } }
    val scroll = rememberScrollState()
    val shown = zonesShown(scroll, found)
    val title = stringResource(Res.string.accounts_profile_time_zone_label)
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        fullHeight = true,
        scroll = scroll,
        row = {
            DockFieldRow(state = input, placeholder = stringResource(Res.string.accounts_profile_mobile_time_zone_search))
        },
    ) {
        PanelTitle(title, supporting = about)
        val suggests = query.isEmpty()
        if (suggests) {
            suggested.forEach { SuggestedRow(it, picked = it.answer == picked, now = now, onPick = { onPick(it.answer) }) }
            PanelLabel(stringResource(Res.string.accounts_profile_mobile_time_zone_all), value = found.size.toString())
        }
        found.take(shown).forEach { zone ->
            PickRow(
                text = zone.city,
                // Two cities of one name, such as an old name of the same zone, are told apart by where they are.
                supporting = zone.id.takeIf { zone.city in sharedCities },
                // The one set now is ticked once: among the suggested ones while they show.
                picked = zone.id == picked && !(suggests && suggested.any { it.answer == picked }),
                onPick = { onPick(zone.id) },
                lead = { LeadTime(timeIn(zone.id, now)) },
            )
        }
        if (found.isEmpty()) NoMatchText(stringResource(Res.string.accounts_profile_mobile_time_zone_no_match, query))
    }
}

private class Zone(
    val id: String,
) {
    val city: String = zoneName(id)

    /** Whether it is named after a place, unlike `EST5EDT` and the other old names, which come last. */
    val isPlace: Boolean = id.substringBefore('/') in Regions
}

private val Regions =
    setOf("Africa", "America", "Antarctica", "Arctic", "Asia", "Atlantic", "Australia", "Europe", "Indian", "Pacific")

/** The tile leads to what the zone is: the family's or the phone's, with its city and the time there under it. */
@Composable
private fun SuggestedRow(
    suggested: SuggestedZone,
    picked: Boolean,
    now: Instant,
    onPick: () -> Unit,
) {
    val city = zoneName(suggested.zone)
    val time = timeIn(suggested.zone, now)
    val title = suggested.title?.let { stringResource(it) }
    PickRow(
        text = title ?: city,
        supporting = if (title == null) time else "$city · $time",
        picked = picked,
        onPick = onPick,
        lead = { LeadTile(suggested.icon) },
    )
}

private fun timeIn(
    zone: String,
    now: Instant,
): String = clockText(now.toLocalDateTime(familyTimeZoneOf(zone)).time)

/** How many of the zones [found] to show: more as [scroll] nears the end, and from the start for others found. */
@Composable
private fun zonesShown(
    scroll: ScrollState,
    found: List<Zone>,
): Int {
    var shown by remember(found) { mutableIntStateOf(ZONES_AT_ONCE) }
    val total by rememberUpdatedState(found.size)
    LaunchedEffect(found) { scroll.scrollTo(0) }
    LaunchedEffect(found, shown) {
        if (shown >= total) return@LaunchedEffect
        // The rows just added are laid out first, else the list still seems to be at its end.
        withFrameNanos {}
        snapshotFlow { scroll.maxValue - scroll.value < scroll.viewportSize }.first { it }
        shown += ZONES_AT_ONCE
    }
    return shown
}

/** Whether [zone] holds [query], whatever the case, a space matching the zone's underscores. */
internal fun matchesZone(
    zone: String,
    query: String,
): Boolean {
    val wanted = query.trim().replace('_', ' ')
    return wanted.isEmpty() || zone.replace('_', ' ').isFoundBy(wanted)
}
