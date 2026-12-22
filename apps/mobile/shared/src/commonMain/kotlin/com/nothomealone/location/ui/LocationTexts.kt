package com.nothomealone.location.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.places.drawable
import com.nothomealone.location.ui.map.isLowBattery
import com.nothomealone.location.ui.map.isStale
import com.nothomealone.notifications.recentTime
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_full
import com.nothomealone.resources.ic_battery_low
import com.nothomealone.resources.ic_battery_medium
import com.nothomealone.resources.ic_circle_pause
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.location_states_at_place
import com.nothomealone.resources.location_states_battery
import com.nothomealone.resources.location_states_battery_percent
import com.nothomealone.resources.location_states_hours
import com.nothomealone.resources.location_states_hours_ago
import com.nothomealone.resources.location_states_just_now
import com.nothomealone.resources.location_states_last_seen
import com.nothomealone.resources.location_states_location_off
import com.nothomealone.resources.location_states_minutes
import com.nothomealone.resources.location_states_minutes_ago
import com.nothomealone.resources.location_states_near
import com.nothomealone.resources.location_states_no_position_yet
import com.nothomealone.resources.location_states_not_sharing
import com.nothomealone.resources.location_states_paused
import com.nothomealone.resources.location_states_paused_until
import com.nothomealone.resources.location_states_unnamed_place
import com.nothomealone.resources.mobile_notifications_day_and_time
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/**
 * How long ago [moment] was, as the map and the cards say it: "Just now", "3 min ago", "5 h ago", then from a day
 * on the moment itself, "Yesterday, 18:05", as the web's useAgo does.
 */
@Composable
fun agoText(
    moment: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val elapsed = now - moment
    return when {
        agoSaysTheMoment(moment, now) -> recentTime(moment, now, timeZone)
        elapsed < 1.minutes -> stringResource(Res.string.location_states_just_now)
        elapsed < 1.hours -> elapsed.inWholeMinutes.toInt().let { pluralStringResource(Res.plurals.location_states_minutes_ago, it, it) }
        else -> elapsed.inWholeHours.toInt().let { pluralStringResource(Res.plurals.location_states_hours_ago, it, it) }
    }
}

/** [agoText] without "ago", as the map's chips and rows say it beside a name: "Just now", "3 min", "5 h", then the moment. */
@Composable
fun shortAgoText(
    moment: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val elapsed = now - moment
    return when {
        agoSaysTheMoment(moment, now) -> recentTime(moment, now, timeZone)
        elapsed < 1.minutes -> stringResource(Res.string.location_states_just_now)
        elapsed < 1.hours -> elapsed.inWholeMinutes.toInt().let { pluralStringResource(Res.plurals.location_states_minutes, it, it) }
        else -> elapsed.inWholeHours.toInt().let { pluralStringResource(Res.plurals.location_states_hours, it, it) }
    }
}

/** Whether [agoText] says the moment itself, a day or more ago, rather than how long ago it was. */
fun agoSaysTheMoment(
    moment: Instant,
    now: Instant,
): Boolean = now - moment >= 1.days

/** A position's place name: "At School", or "near Marszałkowska, Śródmieście"; null when nothing near is named. */
@Composable
fun placeNameText(placeName: PlaceName?): String? =
    when (placeName) {
        null -> {
            null
        }

        is PlaceName.AtPlace -> {
            stringResource(Res.string.location_states_at_place, placeName.name)
        }

        is PlaceName.Near -> {
            stringResource(Res.string.location_states_near, listOfNotNull(placeName.road, placeName.area).joinToString(", "))
        }
    }

/** The end of a pause as it is said: "18:00" today, with its day after today: "Mon 08:00". */
@Composable
fun untilText(
    moment: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val time = clockTime(moment, timeZone)
    val day = moment.toLocalDateTime(timeZone)
    if (day.date == now.toLocalDateTime(timeZone).date) return time
    return stringResource(Res.string.mobile_notifications_day_and_time, stringResource(shortWeekday(day.dayOfWeek)), time)
}

/** How the line under a member's name reads: a Child's location off in the warning colour, a silent phone muted. */
enum class LineTone { Default, Warning, Muted }

/** The line under a member's name: where they are, or what the caller is shown instead, with an icon or none. */
data class MemberLine(
    val icon: DrawableResource?,
    val text: String,
    val tone: LineTone,
)

/**
 * What the map and a member's card say under a member's name (docs/location/spec.md#features): their place
 * name, with the icon of the family's place they are at among [places], "Last seen …" once their phone stopped
 * sending, "Paused until …", "Not sharing" or "Location off". A member who shares with the caller never just
 * disappears (design 2).
 */
@Composable
fun memberLine(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
    places: List<Place> = emptyList(),
): MemberLine {
    val latest = onMap.latest
    return when {
        onMap.sharing == SharingState.Paused -> {
            val until = onMap.pausedUntil
            MemberLine(
                icon = Res.drawable.ic_circle_pause,
                text =
                    if (until == null) {
                        stringResource(Res.string.location_states_paused)
                    } else {
                        stringResource(Res.string.location_states_paused_until, untilText(until, now, timeZone))
                    },
                tone = LineTone.Default,
            )
        }

        onMap.sharing == SharingState.NotSharing -> {
            MemberLine(Res.drawable.ic_eye_off, stringResource(Res.string.location_states_not_sharing), LineTone.Default)
        }

        onMap.sharing == SharingState.LocationOff -> {
            MemberLine(Res.drawable.ic_map_pin_off, stringResource(Res.string.location_states_location_off), LineTone.Warning)
        }

        latest == null -> {
            MemberLine(Res.drawable.ic_map_pin, stringResource(Res.string.location_states_no_position_yet), LineTone.Muted)
        }

        isStale(latest.recordedAt, now) -> {
            MemberLine(
                icon = Res.drawable.ic_clock,
                text = stringResource(Res.string.location_states_last_seen, agoText(latest.recordedAt, now, timeZone)),
                tone = LineTone.Muted,
            )
        }

        else -> {
            val placeId = (latest.placeName as? PlaceName.AtPlace)?.placeId
            MemberLine(
                icon = places.find { it.id == placeId }?.icon?.drawable,
                text = placeNameText(latest.placeName) ?: stringResource(Res.string.location_states_unnamed_place),
                tone = LineTone.Default,
            )
        }
    }
}

/**
 * A member in a word or two, as the map's chips say it under their name: how old the position on the map is, "Paused",
 * else the whole [memberLine], such as "Not sharing".
 */
@Composable
fun shortMemberText(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
): String {
    val recordedAt = onMap.latest?.recordedAt?.takeIf { onMap.onMap }
    return when {
        recordedAt != null -> shortAgoText(recordedAt, now, timeZone)
        onMap.sharing == SharingState.Paused -> stringResource(Res.string.location_states_paused)
        else -> memberLine(onMap, now, timeZone).text
    }
}

/**
 * Where a member is in a word or two, as Today says it: the family's place they are at, "School", unless their phone
 * stopped sending since; "Location off"; else as the map's chips say it ([shortMemberText]).
 */
@Composable
fun whereaboutsText(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
): String {
    val place = onMap.latest?.takeUnless { isStale(it.recordedAt, now) }?.placeName as? PlaceName.AtPlace
    return when {
        onMap.sharing == SharingState.LocationOff -> stringResource(Res.string.location_states_location_off)
        place != null && onMap.onMap -> place.name
        else -> shortMemberText(onMap, now, timeZone)
    }
}

/** The colour of a [MemberLine]'s [tone]. */
@Composable
fun lineColour(tone: LineTone): Color =
    when (tone) {
        LineTone.Default -> NhaTheme.colors.mutedForeground
        LineTone.Warning -> NhaTheme.colors.warningForeground
        LineTone.Muted -> NhaTheme.colors.subtleForeground
    }

/** A [MemberLine] drawn: its icon and text in its tone's colour, on one line. */
@Composable
fun MemberLineText(
    line: MemberLine,
    modifier: Modifier = Modifier,
) {
    val colour = lineColour(line.tone)
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        line.icon?.let { Icon(icon = it, contentDescription = null, size = NhaSpacing.space4, tint = colour) }
        Text(text = line.text, style = NhaTheme.typography.bodySm, color = colour, singleLine = true, overflow = TextOverflow.Ellipsis)
    }
}

/**
 * A phone's battery level with its icon: in the warning colour under 15%, full from 80%. Shown only, never an
 * alert, as a low-battery alert is on the later list (design 1.2).
 */
@Composable
fun BatteryLevel(
    percent: Int,
    modifier: Modifier = Modifier,
    colour: Color = NhaTheme.colors.mutedForeground,
) {
    val low = isLowBattery(percent)
    val tint = if (low) NhaTheme.colors.warningForeground else colour
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            icon =
                when {
                    low -> Res.drawable.ic_battery_low
                    percent < FULL_BATTERY_PERCENT -> Res.drawable.ic_battery_medium
                    else -> Res.drawable.ic_battery_full
                },
            contentDescription = stringResource(Res.string.location_states_battery),
            size = NhaSpacing.space3Point5,
            tint = tint,
        )
        Text(
            text = stringResource(Res.string.location_states_battery_percent, percent.toString()),
            style = NhaTheme.typography.bodySm,
            color = tint,
            singleLine = true,
        )
    }
}

private const val FULL_BATTERY_PERCENT = 80
