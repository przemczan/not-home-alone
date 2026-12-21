package com.nothomealone.location.ui.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import com.composeunstyled.Text
import com.nothomealone.admin.roleName
import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.places.PlaceTile
import com.nothomealone.location.places.PlaceTileTone
import com.nothomealone.location.places.drawable
import com.nothomealone.location.ui.BatteryLevel
import com.nothomealone.location.ui.LineTone
import com.nothomealone.location.ui.agoSaysTheMoment
import com.nothomealone.location.ui.agoText
import com.nothomealone.location.ui.memberLine
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_locate_fixed
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_radar
import com.nothomealone.resources.ic_triangle_alert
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
import com.nothomealone.resources.location_map_card_accurate_to
import com.nothomealone.resources.location_map_card_ago_and_time
import com.nothomealone.resources.location_map_card_alert_arrive
import com.nothomealone.resources.location_map_card_alert_both
import com.nothomealone.resources.location_map_card_alert_leave
import com.nothomealone.resources.location_map_card_alert_none
import com.nothomealone.resources.location_map_card_alerts
import com.nothomealone.resources.location_map_card_back
import com.nothomealone.resources.location_map_card_last_seen
import com.nothomealone.resources.location_map_card_last_seen_at
import com.nothomealone.resources.location_map_card_last_seen_near
import com.nothomealone.resources.location_map_card_off_alert_body
import com.nothomealone.resources.location_map_card_off_alert_title
import com.nothomealone.resources.location_map_card_open_history
import com.nothomealone.resources.location_states_last_seen
import com.nothomealone.resources.location_states_location_off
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
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.tappable
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt
import kotlin.time.Instant

/**
 * B.2: a person's card in the map's sheet. A header with their avatar, name, role and Close; a place block, "At School"
 * with the place's icon and "3 min ago · 14:32"; meta chips with their battery and "Accurate to 20 m"; "Locate now" and
 * "History" as two outline buttons, with where [locate] stands (design 1.3); and, at one of the family's places
 * ([place]), whether the member gets an alert as they arrive or leave, by their own [alert], with "Alerts" opening the
 * place's card ([onOpenAlerts]). For a Child whose location is off, the place block says "Location off" and when they
 * were last seen, a warning says why, and only History stays; for someone paused or not sharing, what the member is shown
 * instead. [compact], as the sheet rests at its lowest stop, keeps only the header, with where they are under the name.
 */
@Composable
internal fun MemberCard(
    onMap: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
    onClose: () -> Unit,
    onOpenHistory: (memberId: String) -> Unit,
    modifier: Modifier = Modifier,
    place: Place? = null,
    alert: PlaceAlert? = null,
    onOpenAlerts: (placeId: String) -> Unit = {},
    locate: MemberLocate? = null,
    onLocate: (memberId: String) -> Unit = {},
    compact: Boolean = false,
) {
    val off = onMap.sharing == SharingState.LocationOff
    val sharing = onMap.sharing == SharingState.Sharing
    // Only someone who shares now, or whose location went off, shows where they were last.
    val shown = onMap.latest?.takeIf { sharing || off }
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space1, bottom = NhaSpacing.space4)
                .testTag("location-card-${onMap.member.id}"),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
    ) {
        CardHeader(onMap, onClose, line = if (compact) memberLine(onMap, now, timeZone).text else null)
        if (compact) return@Column
        WhereBlock(onMap, shown, place, now, timeZone)
        if (off) {
            Alert(
                title = stringResource(Res.string.location_map_card_off_alert_title, onMap.member.displayName),
                text = stringResource(Res.string.location_map_card_off_alert_body, onMap.member.displayName),
                variant = AlertVariant.Warning,
                icon = Res.drawable.ic_triangle_alert,
                modifier = Modifier.fillMaxWidth().testTag("location-card-off"),
            )
        }
        if (sharing) locate?.let { LocateAlert(it.step, onMap, now, timeZone) }
        if (shown != null && sharing) MetaChips(shown)
        when {
            sharing -> {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    LocateButton(locate?.step, onClick = { onLocate(onMap.member.id) }, modifier = Modifier.weight(1f))
                    HistoryButton(onClick = { onOpenHistory(onMap.member.id) }, modifier = Modifier.weight(1f))
                }
                when (locate?.step) {
                    LocateStep.Locating -> {
                        Note(Res.drawable.ic_info, stringResource(Res.string.location_locate_asking, onMap.member.displayName))
                    }

                    LocateStep.NoAnswer -> {
                        Note(Res.drawable.ic_info, stringResource(Res.string.location_locate_no_answer_note))
                    }

                    else -> {}
                }
            }

            off -> {
                HistoryButton(onClick = { onOpenHistory(onMap.member.id) }, modifier = Modifier.fillMaxWidth())
            }
        }
        if (sharing && place != null) AlertsLine(onMap.member.displayName, place, alert, onOpenAlerts)
    }
}

/** The design's `.pc-head`: a 48 dp avatar, the name, their role or [line], and Close. */
@Composable
private fun CardHeader(
    onMap: MemberOnMap,
    onClose: () -> Unit,
    line: String?,
) {
    val member = onMap.member
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(name = member.displayName, color = memberColor(member.colour), size = AvatarSize.Lg, photoUrl = member.avatarUrl)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.spacePx)) {
            Text(text = member.displayName, style = NhaTheme.typography.cardTitle, color = NhaTheme.colors.foreground, singleLine = true)
            (line ?: member.role?.let { roleName(it) })?.let {
                Text(text = it, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground, singleLine = true)
            }
        }
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.location_map_card_back),
            onClick = onClose,
            modifier = Modifier.testTag("location-card-close"),
        )
    }
}

/**
 * The design's `.pc-where`: a tile and where the person is in bold, with when under it: "At School" and "3 min ago ·
 * 14:32"; "Location off" and "Last seen 14:02 · near Puławska"; or "Paused until 18:00" alone.
 */
@Composable
private fun WhereBlock(
    onMap: MemberOnMap,
    shown: LatestPosition?,
    place: Place?,
    now: Instant,
    timeZone: TimeZone,
) {
    val off = onMap.sharing == SharingState.LocationOff
    val line = memberLine(onMap, now, timeZone)
    val (icon, tone) =
        when {
            off -> Res.drawable.ic_map_pin_off to PlaceTileTone.Warning
            place != null && shown != null -> place.icon.drawable to PlaceTileTone.Place
            shown != null -> Res.drawable.ic_map_pin to PlaceTileTone.OnMap
            else -> (line.icon ?: Res.drawable.ic_map_pin) to PlaceTileTone.OnMap
        }
    val title =
        when {
            off -> stringResource(Res.string.location_states_location_off)
            shown != null -> placeNameText(shown.placeName) ?: stringResource(Res.string.location_states_unnamed_place)
            else -> line.text
        }
    val shape = RoundedCornerShape(NhaRadius.md)
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, shape)
                .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3)
                .testTag("location-card-where"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PlaceTile(icon, tone = tone)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            Text(text = title, style = NhaTheme.typography.cardTitle, color = NhaTheme.colors.foreground)
            if (shown != null) {
                Text(
                    text = whenText(shown, off, now, timeZone),
                    style = NhaTheme.typography.bodySm,
                    color =
                        if (line.tone == LineTone.Warning &&
                            !off
                        ) {
                            NhaTheme.colors.warningForeground
                        } else {
                            NhaTheme.colors.mutedForeground
                        },
                )
            }
        }
    }
}

/**
 * "3 min ago · 14:32"; "Last seen 3 h ago · 11:35" once the phone stopped sending; "Last seen 14:02 · near Puławska" with
 * location off.
 */
@Composable
private fun whenText(
    shown: LatestPosition,
    off: Boolean,
    now: Instant,
    timeZone: TimeZone,
): String {
    val ago = agoText(shown.recordedAt, now, timeZone)
    return when {
        off -> {
            val time = recentTime(shown.recordedAt, now, timeZone)
            placeNameText(shown.placeName)?.let { stringResource(Res.string.location_map_card_last_seen_near, time, it) }
                ?: stringResource(Res.string.location_map_card_last_seen_at, time)
        }

        agoSaysTheMoment(shown.recordedAt, now) -> {
            stringResource(Res.string.location_states_last_seen, ago)
        }

        isStale(shown.recordedAt, now) -> {
            stringResource(Res.string.location_map_card_last_seen, ago, clockTime(shown.recordedAt, timeZone))
        }

        else -> {
            stringResource(Res.string.location_map_card_ago_and_time, ago, clockTime(shown.recordedAt, timeZone))
        }
    }
}

/** The design's `.pc-meta`: the battery, and how accurate the position is in plain words. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MetaChips(shown: LatestPosition) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        shown.batteryPercent?.let { battery -> MetaChip { BatteryLevel(battery) } }
        MetaChip {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    icon = Res.drawable.ic_locate_fixed,
                    contentDescription = null,
                    size = NhaSpacing.space4,
                    tint = NhaTheme.colors.mutedForeground,
                )
                Text(
                    text = stringResource(Res.string.location_map_card_accurate_to, shown.accuracyMeters.roundToInt().toString()),
                    style = NhaTheme.typography.label,
                    color = NhaTheme.colors.mutedForeground,
                    singleLine = true,
                )
            }
        }
    }
}

/** The design's `.meta-chip`: a 32 dp pill with a border around [content]. */
@Composable
private fun MetaChip(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(NhaRadius.full)
    Row(
        modifier =
            Modifier
                .height(NhaSpacing.space8)
                .background(NhaTheme.colors.card, shape)
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, shape)
                .padding(start = NhaSpacing.space2Point5, end = NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) { content() }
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
        variant = ButtonVariant.Secondary,
        leadingIcon = Res.drawable.ic_radar,
        loading = step == LocateStep.Locating,
        modifier = modifier.testTag("location-card-locate"),
    )
}

@Composable
private fun HistoryButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        text = stringResource(Res.string.location_map_card_open_history),
        onClick = onClick,
        variant = ButtonVariant.Secondary,
        leadingIcon = Res.drawable.ic_history,
        modifier = modifier.testTag("location-card-history"),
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

/**
 * The design's `.pc-line`: "You get an alert when Ola arrives at or leaves School." by the member's own [alert] for
 * [place], then "Alerts", which opens the place's card and its Tell me when.
 */
@Composable
private fun AlertsLine(
    name: String,
    place: Place,
    alert: PlaceAlert?,
    onOpenAlerts: (placeId: String) -> Unit,
) {
    val said =
        stringResource(
            when {
                alert?.onArrive == true && alert.onLeave -> Res.string.location_map_card_alert_both
                alert?.onArrive == true -> Res.string.location_map_card_alert_arrive
                alert?.onLeave == true -> Res.string.location_map_card_alert_leave
                else -> Res.string.location_map_card_alert_none
            },
            name,
            place.name,
        )
    val link = stringResource(Res.string.location_map_card_alerts)
    val colors = NhaTheme.colors
    Row(
        // At least 48 dp high, as a line of small text alone is too small a target.
        modifier =
            Modifier
                .fillMaxWidth()
                .minimumTouchTarget()
                .tappable { onOpenAlerts(place.id) }
                .testTag("location-card-alerts"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Icon(
            icon = Res.drawable.ic_bell,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = colors.subtleForeground,
            modifier = Modifier.padding(top = NhaSpacing.space0Point5),
        )
        Text(
            text =
                buildAnnotatedString {
                    append(said)
                    append(" ")
                    withStyle(
                        SpanStyle(
                            color = colors.foreground,
                            fontWeight = NhaFontWeight.weightMedium,
                            textDecoration = TextDecoration.Underline,
                        ),
                    ) {
                        append(link)
                    }
                },
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
        )
    }
}

/** A small muted line with an icon under the card's buttons. */
@Composable
private fun Note(
    icon: DrawableResource,
    text: String,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.mutedForeground)
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}
