package com.nothomealone.location.ui.map

import androidx.compose.foundation.background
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.composeunstyled.Text
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.phone.joinNames
import com.nothomealone.location.ui.agoText
import com.nothomealone.location.ui.placeNameText
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_circle_pause
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_map_card_back
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_you_accuracy
import com.nothomealone.resources.location_phone_you_change_who
import com.nothomealone.resources.location_phone_you_family_sees
import com.nothomealone.resources.location_phone_you_last_shared
import com.nothomealone.resources.location_phone_you_not_sharing
import com.nothomealone.resources.location_phone_you_only_you
import com.nothomealone.resources.location_phone_you_paused
import com.nothomealone.resources.location_phone_you_paused_until
import com.nothomealone.resources.location_phone_you_seen_by
import com.nothomealone.resources.location_phone_you_this_phone
import com.nothomealone.resources.location_phone_you_title
import com.nothomealone.resources.location_phone_you_your_sharing
import com.nothomealone.resources.location_states_location_off
import com.nothomealone.resources.location_states_not_sharing
import com.nothomealone.resources.location_states_paused
import com.nothomealone.resources.location_states_paused_until
import com.nothomealone.resources.location_states_unnamed_place
import com.nothomealone.shell.memberColor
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
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt
import kotlin.time.Instant

/**
 * The member's own card (location-fixes design 1.5), from their dot or their chip: "You", where the dot is from, this
 * phone or their last shared position, and how long ago; where they are and how sure; then who sees them now, by
 * [whoSeesYou]'s names, or while they are paused or not sharing that only they see the dot and what their family sees
 * instead; and "Your sharing", to the Sharing tab. No Locate now and no History: those are about another member.
 * [compact], as the sheet rests at its lowest stop, keeps only its first line.
 */
@Composable
internal fun YourCard(
    you: MemberOnMap,
    dot: YourDot?,
    whoSeesYou: List<String>?,
    now: Instant,
    timeZone: TimeZone,
    onClose: () -> Unit,
    onOpenSharing: () -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
) {
    val seen = dot?.seenByFamily ?: (you.sharing == SharingState.Sharing)
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space4)
                .testTag("location-card-you"),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        YourHeading(you, dot, seen, now, timeZone, onClose)
        if (compact) return@Column
        if (dot != null) WhereYouAre(you, dot)
        if (seen) SeenBy(whoSeesYou) else OnlyYouSee(you, now, timeZone)
        Button(
            text = stringResource(Res.string.location_phone_you_your_sharing),
            onClick = onOpenSharing,
            variant = ButtonVariant.Secondary,
            leadingIcon = Res.drawable.ic_share_2,
            modifier = Modifier.fillMaxWidth().testTag("location-card-your-sharing"),
        )
    }
}

/** "You", with where the dot is from: "This phone · 1 min ago", or "Last shared 5 min ago". */
@Composable
private fun YourHeading(
    you: MemberOnMap,
    dot: YourDot?,
    seen: Boolean,
    now: Instant,
    timeZone: TimeZone,
    onClose: () -> Unit,
) {
    val member = you.member
    val recordedAt = dot?.recordedAt ?: you.latest?.recordedAt
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            size = AvatarSize.Lg,
            photoUrl = member.avatarUrl,
            modifier = Modifier.alpha(if (seen) 1f else HIDDEN_ALPHA),
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            Text(
                text = stringResource(Res.string.location_phone_you_title),
                style = NhaTheme.typography.cardTitle,
                color = NhaTheme.colors.foreground,
                singleLine = true,
            )
            if (recordedAt != null) {
                val ago = agoText(recordedAt, now, timeZone)
                Text(
                    text =
                        if (dot?.fromThisPhone == true) {
                            stringResource(Res.string.location_phone_you_this_phone, ago)
                        } else {
                            stringResource(Res.string.location_phone_you_last_shared, ago)
                        },
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                    singleLine = true,
                )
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
 * The place of the member's last shared position, as the phone's own reading has no name of its own, and how sure the
 * dot is: "Accuracy 12 m".
 */
@Composable
private fun WhereYouAre(
    you: MemberOnMap,
    dot: YourDot,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, colors.border, shape)
                .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = Res.drawable.ic_map_pin, contentDescription = null, size = NhaSpacing.space5, tint = colors.infoForeground)
            Text(
                text = placeNameText(you.latest?.placeName) ?: stringResource(Res.string.location_states_unnamed_place),
                style = NhaTheme.typography.cardTitle,
                color = colors.foreground,
            )
        }
        Text(
            text = stringResource(Res.string.location_phone_you_accuracy, dot.accuracyMeters.roundToInt().toString()),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
        )
    }
}

/** "Tomek, Ewa, Jan and Ola see you. Change who sees you on the Sharing tab."; only the second sentence until known. */
@Composable
private fun SeenBy(whoSeesYou: List<String>?) {
    val names = joinNames(whoSeesYou.orEmpty()) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }
    YourState(
        icon = Res.drawable.ic_circle_check,
        iconTint = NhaTheme.colors.success,
        lead = whoSeesYou?.takeIf { it.isNotEmpty() }?.let { pluralStringResource(Res.plurals.location_phone_you_seen_by, it.size, names) },
        text = stringResource(Res.string.location_phone_you_change_who),
        warning = false,
    )
}

/** "Paused until 18:00. Only you see this dot. Your family sees "Paused until 18:00".", or as they don't share. */
@Composable
private fun OnlyYouSee(
    you: MemberOnMap,
    now: Instant,
    timeZone: TimeZone,
) {
    val until = you.pausedUntil?.let { untilText(it, now, timeZone) }
    val (lead, familySees) =
        when {
            you.sharing == SharingState.Paused && until != null -> {
                stringResource(Res.string.location_phone_you_paused_until, until) to
                    stringResource(Res.string.location_states_paused_until, until)
            }

            you.sharing == SharingState.Paused -> {
                stringResource(Res.string.location_phone_you_paused) to stringResource(Res.string.location_states_paused)
            }

            you.sharing == SharingState.LocationOff -> {
                stringResource(Res.string.location_states_location_off) to stringResource(Res.string.location_states_location_off)
            }

            else -> {
                stringResource(Res.string.location_phone_you_not_sharing) to stringResource(Res.string.location_states_not_sharing)
            }
        }
    YourState(
        icon = Res.drawable.ic_circle_pause,
        iconTint = NhaTheme.colors.warningForeground,
        lead = lead,
        text =
            listOf(
                stringResource(Res.string.location_phone_you_only_you),
                stringResource(Res.string.location_phone_you_family_sees, familySees),
            ).joinToString(" "),
        warning = true,
    )
}

/** The bordered line of who sees the member: its [lead] in bold, then [text]; on the warning colours while hidden. */
@Composable
private fun YourState(
    icon: DrawableResource,
    iconTint: Color,
    lead: String?,
    text: String,
    warning: Boolean,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    val ink = if (warning) colors.warningForeground else colors.mutedForeground
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(if (warning) colors.warningSubtle else Color.Transparent, shape)
                .border(NhaBorderWidth.borderWidth, if (warning) colors.warningBorder else colors.border, shape)
                .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3)
                .testTag("location-card-you-state"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = iconTint)
        Text(
            text =
                buildAnnotatedString {
                    if (lead != null) {
                        withStyle(SpanStyle(fontWeight = NhaFontWeight.weightSemibold, color = if (warning) ink else colors.foreground)) {
                            append(lead)
                        }
                        append(" ")
                    }
                    append(text)
                },
            style = NhaTheme.typography.bodySm,
            color = ink,
            modifier = Modifier.weight(1f),
        )
    }
}

/** The member's own avatar while their family doesn't see them, as their dot is grey. */
private const val HIDDEN_ALPHA = 0.6f
