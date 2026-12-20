package com.nothomealone.location.ui.map

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.ui.BatteryLevel
import com.nothomealone.location.ui.LineTone
import com.nothomealone.location.ui.MemberLine
import com.nothomealone.location.ui.MemberLineText
import com.nothomealone.location.ui.agoSaysTheMoment
import com.nothomealone.location.ui.agoText
import com.nothomealone.location.ui.memberLine
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_locate_fixed
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_locate_action
import com.nothomealone.resources.location_locate_again
import com.nothomealone.resources.location_locate_asking
import com.nothomealone.resources.location_locate_failed
import com.nothomealone.resources.location_locate_locating
import com.nothomealone.resources.location_locate_no_answer_body
import com.nothomealone.resources.location_locate_no_answer_body_never_seen
import com.nothomealone.resources.location_locate_no_answer_note
import com.nothomealone.resources.location_locate_no_answer_title
import com.nothomealone.resources.location_locate_no_phone
import com.nothomealone.resources.location_locate_too_soon
import com.nothomealone.resources.location_map_card_accuracy
import com.nothomealone.resources.location_map_card_accuracy_note
import com.nothomealone.resources.location_map_card_back
import com.nothomealone.resources.location_map_card_battery
import com.nothomealone.resources.location_map_card_history
import com.nothomealone.resources.location_map_card_history_days
import com.nothomealone.resources.location_map_card_last_seen
import com.nothomealone.resources.location_map_card_newest_only
import com.nothomealone.resources.location_map_card_off_body
import com.nothomealone.resources.location_map_card_off_last_seen
import com.nothomealone.resources.location_map_card_off_title
import com.nothomealone.resources.location_map_card_open_history
import com.nothomealone.resources.location_map_card_updated
import com.nothomealone.resources.location_phone_card_metres
import com.nothomealone.resources.location_states_last_seen
import com.nothomealone.resources.location_states_unnamed_place
import com.nothomealone.shell.memberColor
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt
import kotlin.time.Instant

/**
 * A member's card in the sheet over the map (design 1.2): where they are, how long ago and when, their accuracy and
 * battery, how long the family keeps history, and History. For a Child whose location is off, a warning saying so
 * (design 2.2); for a member not on the map, what the member is shown instead. For a member who shares now,
 * "Locate now" beside History, with where [locate] stands (design 1.3): "Locating…", "No answer yet" with the
 * last time seen and "Locate again", or why the server refused. [compact], as the sheet rests at its lowest stop, keeps
 * only its first line, with where they are and how long ago under the name: "Ola · At School · 3 min ago"
 * (location-fixes design 1.3).
 */
@Composable
internal fun MemberCard(
    onMap: MemberOnMap,
    historyDays: Int?,
    now: Instant,
    timeZone: TimeZone,
    onClose: () -> Unit,
    onOpenHistory: (memberId: String) -> Unit,
    modifier: Modifier = Modifier,
    locate: MemberLocate? = null,
    onLocate: (memberId: String) -> Unit = {},
    compact: Boolean = false,
) {
    val off = onMap.sharing == SharingState.LocationOff
    val sharesNow = onMap.sharing == SharingState.Sharing || off
    // Only a member who shares now shows where they were last.
    val shown = onMap.latest?.takeIf { sharesNow }
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space4)
                .testTag("location-card-${onMap.member.id}"),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        CardHeading(onMap, onClose, line = if (compact) firstLine(onMap, now, timeZone) else null)
        if (compact) return@Column
        if (off) LocationOffWarning(onMap, now, timeZone)
        // Design 1.3 shows it under the heading, where the member looks first.
        if (sharesNow) locate?.let { LocateAlert(it.step, onMap, now, timeZone) }
        if (shown == null) {
            MemberLineText(memberLine(onMap, now, timeZone))
        } else {
            WhereAndWhen(shown, stale = off || isStale(shown.recordedAt, now), now = now, timeZone = timeZone)
        }
        if (shown != null && !off) Facts(shown, historyDays)
        if (sharesNow) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                LocateButton(locate?.step, onClick = { onLocate(onMap.member.id) }, modifier = Modifier.weight(1f))
                Button(
                    text = stringResource(Res.string.location_map_card_open_history),
                    onClick = { onOpenHistory(onMap.member.id) },
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_history,
                    modifier = Modifier.weight(1f).testTag("location-card-history"),
                )
            }
            when (locate?.step) {
                LocateStep.Locating -> {
                    Note(stringResource(Res.string.location_locate_asking, onMap.member.displayName))
                }

                LocateStep.NoAnswer -> {
                    Note(stringResource(Res.string.location_locate_no_answer_note))
                }

                else -> {}
            }
        }
        if (shown != null && !off) AccuracyNote()
    }
}

/** "Locate now"; "Locating…" with a spinner while asked; "Locate again" after no answer. */
@Composable
private fun LocateButton(
    step: LocateStep?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        text =
            stringResource(
                when (step) {
                    LocateStep.Locating -> Res.string.location_locate_locating
                    LocateStep.NoAnswer -> Res.string.location_locate_again
                    else -> Res.string.location_locate_action
                },
            ),
        onClick = onClick,
        leadingIcon = Res.drawable.ic_locate_fixed,
        loading = step == LocateStep.Locating,
        modifier = modifier.testTag("location-card-locate"),
    )
}

/** "No answer yet" with the last time seen, or why the phone couldn't be asked; nothing while locating. */
@Composable
private fun LocateAlert(
    step: LocateStep,
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
) {
    val name = onMap.member.displayName
    val modifier = Modifier.fillMaxWidth().testTag("location-card-locate-alert")
    when (step) {
        LocateStep.Locating -> {}

        LocateStep.NoAnswer -> {
            val seen = onMap.latest?.recordedAt
            Alert(
                title = stringResource(Res.string.location_locate_no_answer_title),
                text =
                    if (seen == null) {
                        stringResource(Res.string.location_locate_no_answer_body_never_seen, name)
                    } else {
                        stringResource(
                            Res.string.location_locate_no_answer_body,
                            name,
                            agoText(seen, now, timeZone),
                            clockTime(seen, timeZone),
                        )
                    },
                icon = Res.drawable.ic_clock,
                modifier = modifier,
            )
        }

        LocateStep.NoPhone -> {
            Alert(text = stringResource(Res.string.location_locate_no_phone, name), modifier = modifier)
        }

        LocateStep.TooSoon -> {
            Alert(text = stringResource(Res.string.location_locate_too_soon), modifier = modifier)
        }

        LocateStep.Failed -> {
            Alert(text = stringResource(Res.string.location_locate_failed, name), variant = AlertVariant.Warning, modifier = modifier)
        }
    }
}

/** Where the member is and how long ago, on one line: "At School · 3 min ago", or what the member is shown instead. */
@Composable
private fun firstLine(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
): MemberLine {
    val line = memberLine(onMap, now, timeZone)
    val latest = onMap.latest
    val fresh = latest != null && line.tone == LineTone.Default && onMap.sharing == SharingState.Sharing
    return if (fresh) line.copy(text = listOf(line.text, agoText(latest.recordedAt, now, timeZone)).joinToString(" · ")) else line
}

@Composable
private fun CardHeading(
    onMap: MemberOnMap,
    onClose: () -> Unit,
    line: MemberLine?,
) {
    val member = onMap.member
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(name = member.displayName, color = memberColor(member.colour), size = AvatarSize.Lg, photoUrl = member.avatarUrl)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            Text(text = member.displayName, style = NhaTheme.typography.cardTitle, color = NhaTheme.colors.foreground, singleLine = true)
            line?.let { MemberLineText(it) }
        }
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.location_map_card_back),
            onClick = onClose,
            modifier = Modifier.testTag("location-card-close"),
        )
    }
}

/** Design 2.2: the Child's location is off; every Parent was told. */
@Composable
private fun LocationOffWarning(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
) {
    val name = onMap.member.displayName
    val lastSeen =
        onMap.latest?.let {
            stringResource(
                Res.string.location_map_card_off_last_seen,
                recentTime(it.recordedAt, now, timeZone),
            )
        }
    Alert(
        title = stringResource(Res.string.location_map_card_off_title, name),
        text = listOfNotNull(stringResource(Res.string.location_map_card_off_body, name), lastSeen).joinToString(" "),
        variant = AlertVariant.Warning,
        icon = Res.drawable.ic_map_pin_off,
        modifier = Modifier.fillMaxWidth(),
    )
}

/** Their place name, then how long ago and when: "Updated 3 min ago · 14:32". */
@Composable
private fun WhereAndWhen(
    shown: LatestPosition,
    stale: Boolean,
    now: Instant,
    timeZone: TimeZone,
) {
    val ago = agoText(shown.recordedAt, now, timeZone)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = Res.drawable.ic_map_pin, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.foreground)
            Text(
                text = placeNameText(shown.placeName) ?: stringResource(Res.string.location_states_unnamed_place),
                style = NhaTheme.typography.label,
                color = NhaTheme.colors.foreground,
            )
        }
        Text(
            text =
                when {
                    agoSaysTheMoment(shown.recordedAt, now) -> stringResource(Res.string.location_states_last_seen, ago)
                    stale -> stringResource(Res.string.location_map_card_last_seen, ago, clockTime(shown.recordedAt, timeZone))
                    else -> stringResource(Res.string.location_map_card_updated, ago, clockTime(shown.recordedAt, timeZone))
                },
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/** Accuracy, battery and how long history is kept, side by side in a bordered box. */
@Composable
private fun Facts(
    shown: LatestPosition,
    historyDays: Int?,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, RoundedCornerShape(NhaRadius.md))
                .padding(NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Fact(stringResource(Res.string.location_map_card_accuracy), Modifier.weight(1f)) {
            FactValue(stringResource(Res.string.location_phone_card_metres, shown.accuracyMeters.roundToInt().toString()))
        }
        val battery = shown.batteryPercent
        if (battery != null) {
            Fact(stringResource(Res.string.location_map_card_battery), Modifier.weight(1f)) {
                BatteryLevel(battery, colour = NhaTheme.colors.foreground)
            }
        }
        if (historyDays != null) {
            Fact(stringResource(Res.string.location_map_card_history), Modifier.weight(1f)) {
                FactValue(
                    if (historyDays == 0) {
                        stringResource(Res.string.location_map_card_newest_only)
                    } else {
                        pluralStringResource(Res.plurals.location_map_card_history_days, historyDays, historyDays)
                    },
                )
            }
        }
    }
}

/** One of the card's facts: a small label over its value. */
@Composable
private fun Fact(
    label: String,
    modifier: Modifier = Modifier,
    value: @Composable () -> Unit,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
        Text(text = label, style = NhaTheme.typography.caption, color = NhaTheme.colors.mutedForeground, singleLine = true)
        value()
    }
}

@Composable
private fun FactValue(text: String) {
    Text(text = text, style = NhaTheme.typography.label, color = NhaTheme.colors.foreground, singleLine = true)
}

@Composable
private fun AccuracyNote() = Note(stringResource(Res.string.location_map_card_accuracy_note))

/** A small muted line with an info icon under the card's buttons. */
@Composable
private fun Note(text: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Icon(icon = Res.drawable.ic_info, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.mutedForeground)
        Text(
            text = text,
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}
