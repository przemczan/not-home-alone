package com.nothomealone.location.sharing

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_sharing_status_paused
import com.nothomealone.resources.location_sharing_status_view_only
import com.nothomealone.resources.location_your_location_family_sees_not_sharing
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.resources.location_your_location_off
import com.nothomealone.resources.location_your_location_on
import com.nothomealone.resources.location_your_location_open
import com.nothomealone.resources.location_your_location_seen_by
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/** What the capsule shows (redesign B.1 and B.3): your state, until when a pause lasts, and who sees you. */
data class YourLocationCapsuleState(
    val mode: YourLocationMode,
    val pausedUntil: Instant?,
    /** Who sees you while your location is on: those you chose, for a while, and a Child's Parents. */
    val seeing: List<Member>,
    /** View only on Location: the member sees the map without sharing. */
    val viewOnly: Boolean,
    val now: Instant,
) {
    constructor(sharing: YourSharing) : this(
        mode = sharing.mode,
        pausedUntil = sharing.pausedUntil,
        seeing = sharing.alreadySeeing,
        viewOnly = !sharing.canEdit,
        now = sharing.now,
    )
}

/** B.1 and B.3: your state on the map, always in sight; tapping it opens Your location. */
@Composable
fun YourLocationCapsule(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val viewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing")
    val state by viewModel.capsule.collectAsStateWithLifecycle()
    state?.let { YourLocationCapsuleContent(state = it, onClick = onClick, modifier = modifier) }
}

/**
 * The capsule drawn from [state]: a dot (green on, amber paused, grey off), your state in bold and who sees you under
 * it, then a chevron, on a card-coloured surface with a shadow, amber while paused. TalkBack hears it as one button.
 */
@Composable
internal fun YourLocationCapsuleContent(
    state: YourLocationCapsuleState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = deviceTimeZone(),
) {
    val colors = NhaTheme.colors
    // A member with view only doesn't share, so reads as off whatever the settings still hold.
    val mode = if (state.viewOnly) YourLocationMode.Off else state.mode
    val paused = mode == YourLocationMode.Paused
    val title = capsuleTitle(state, timeZone)
    val line = capsuleLine(state)
    val openLabel = stringResource(Res.string.location_your_location_open)
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val textColor = if (paused) colors.warningForeground else colors.foreground
    Row(
        modifier =
            modifier
                .testTag("location-your-capsule")
                .heightIn(min = CAPSULE_HEIGHT)
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .clip(shape)
                .background(if (paused) colors.warningSubtle else colors.card)
                .border(NhaBorderWidth.borderWidth, if (paused) colors.warningBorder else colors.border, shape)
                .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
                .nhaFocusRing(interactionSource, shape)
                .clearAndSetSemantics {
                    contentDescription = "$title. $line"
                    role = Role.Button
                    onClick(label = openLabel) {
                        onClick()
                        true
                    }
                }.padding(start = NhaSpacing.space4, end = NhaSpacing.space1Point5, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        StateDot(mode)
        Column(modifier = Modifier.weight(1f, fill = false)) {
            Text(text = title, style = NhaTheme.typography.label, color = textColor, maxLines = 1)
            Text(
                text = line,
                style = NhaTheme.typography.bodySm,
                color = if (paused) colors.warningForeground else colors.mutedForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        ListRowChevron()
    }
}

/** The design's `.live` dot: 10 dp in the state's colour with a 3 dp halo of its subtle tint. */
@Composable
internal fun StateDot(mode: YourLocationMode) {
    val colors = NhaTheme.colors
    val (dot, halo) =
        when (mode) {
            YourLocationMode.On -> colors.success to colors.successSubtle
            YourLocationMode.Paused -> colors.warning to colors.warningSubtle
            YourLocationMode.Off -> colors.subtleForeground to colors.secondary
        }
    Box(modifier = Modifier.size(DOT_HALO).background(halo, CircleShape), contentAlignment = Alignment.Center) {
        Box(modifier = Modifier.size(DOT).background(dot, CircleShape))
    }
}

@Composable
private fun capsuleTitle(
    state: YourLocationCapsuleState,
    timeZone: TimeZone,
): String {
    val pausedUntil = state.pausedUntil
    return when {
        state.viewOnly -> stringResource(Res.string.location_sharing_status_view_only)
        state.mode == YourLocationMode.Off -> stringResource(Res.string.location_your_location_off)
        pausedUntil != null -> stringResource(Res.string.location_sharing_status_paused, untilText(pausedUntil, state.now, timeZone))
        else -> stringResource(Res.string.location_your_location_on)
    }
}

@Composable
private fun capsuleLine(state: YourLocationCapsuleState): String =
    when {
        state.mode == YourLocationMode.Off && !state.viewOnly -> {
            stringResource(Res.string.location_your_location_family_sees_not_sharing)
        }

        state.mode == YourLocationMode.On && !state.viewOnly && state.seeing.isNotEmpty() -> {
            pluralStringResource(Res.plurals.location_your_location_seen_by, state.seeing.size, namesOf(state.seeing))
        }

        else -> {
            stringResource(Res.string.location_your_location_nobody_sees)
        }
    }

/** The design's 56 dp, above the 48 dp touch target. */
private val CAPSULE_HEIGHT = NhaSpacing.space14
private val DOT = NhaSpacing.space2Point5
private val DOT_HALO = DOT + NhaSpacing.space1Point5
