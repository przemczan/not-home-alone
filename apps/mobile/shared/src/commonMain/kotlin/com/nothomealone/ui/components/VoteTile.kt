package com.nothomealone.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

/** Up to so many voters all show; with more, one fewer does, beside how many the rest are. */
private const val ALL_VOTERS_SHOWN = 3

/** The faces and the count, as wide on every tile, so the bars are as long and can be compared. */
private val VotersWidth = NhaSpacing.space24

/** What a [VoteTile] does: a tap votes, and holding it opens the row's options, named by [holdLabel]. */
class VoteTileActions(
    val onVote: () -> Unit,
    val onHold: () -> Unit,
    val holdLabel: String,
)

/**
 * One option of a vote (docs/mobile-app/ui-guidelines.md, section 4): its [text], a bar of the [share] of those who
 * voted, and its [voters], the viewer first. With [actions] it is a grey tile to tap, outlined in `primary` once it
 * is [mine]; without them it is flat, as high, and can only be read. The check marks the viewer's own either way.
 * [strong] fills the bar in `primary`: the viewer's own while the vote is open, the winner's once it is closed, which
 * a [note] such as "Most votes" says too.
 *
 * Screen readers hear only the [description], with whether it is chosen on one that can be tapped.
 */
@Composable
fun VoteTile(
    text: String,
    voters: List<AvatarStackMember>,
    share: Float,
    mine: Boolean,
    strong: Boolean,
    description: String,
    actions: VoteTileActions?,
    modifier: Modifier = Modifier,
    note: String? = null,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val fill =
        when {
            actions == null -> Color.Transparent
            pressed -> colors.accentPressed
            else -> DesignLook.fill
        }
    val tap =
        if (actions == null) {
            Modifier.semantics { contentDescription = description }
        } else {
            Modifier
                .nhaFocusRing(interactionSource, shape)
                .background(fill, shape)
                .then(if (mine) Modifier.border(NhaSpacing.space0Point5, colors.primary, shape) else Modifier)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Checkbox,
                    onLongClickLabel = actions.holdLabel,
                    onLongClick = actions.onHold,
                    onClick = actions.onVote,
                ).semantics {
                    contentDescription = description
                    toggleableState = ToggleableState(mine)
                }
        }
    Box(modifier = modifier.fillMaxWidth().heightIn(min = NhaSpacing.space16).then(tap)) {
        Column(
            modifier =
                Modifier
                    .clearAndSetSemantics {}
                    .fillMaxWidth()
                    .padding(
                        horizontal = if (actions == null) NhaSpacing.space0 else NhaSpacing.space3Point5,
                        vertical = NhaSpacing.space2Point5,
                    ),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Text(
                    text = text,
                    style = NhaTheme.typography.body,
                    fontWeight =
                        if (note != null || (mine && actions != null)) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                    color = colors.foreground,
                    modifier = Modifier.weight(1f),
                )
                if (mine) Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space5, tint = colors.foreground)
            }
            // The ring around each face is the tile's own colour.
            ShareAndVoters(share, voters, strong, ring = if (actions == null) colors.page else fill)
            if (note != null) Text(text = note, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
        }
    }
}

/** The bar beside the voters, or over them where large text leaves no room. */
@Composable
private fun ShareAndVoters(
    share: Float,
    voters: List<AvatarStackMember>,
    strong: Boolean,
    ring: Color,
) {
    val shown by animateFloatAsState(
        targetValue = share,
        animationSpec = if (NhaTheme.reducedMotion) snap() else tween(NhaDuration.durationBase, easing = NhaEasing.easeOut),
    )
    val bar: @Composable (Modifier) -> Unit = { modifier ->
        ProgressBar(
            progress = shown,
            modifier = modifier,
            variant = if (strong) ProgressBarVariant.Strong else ProgressBarVariant.Quiet,
            size = ProgressBarSize.Large,
        )
    }
    if (largeText) {
        bar(Modifier.padding(vertical = NhaSpacing.space1))
        Voters(voters, ring, Arrangement.SpaceBetween, Modifier.fillMaxWidth())
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            bar(Modifier.weight(1f))
            Voters(voters, ring, Arrangement.spacedBy(NhaSpacing.space1Point5, Alignment.End), Modifier.width(VotersWidth))
        }
    }
}

@Composable
private fun Voters(
    voters: List<AvatarStackMember>,
    ring: Color,
    arrangement: Arrangement.Horizontal,
    modifier: Modifier,
) {
    Row(
        modifier = modifier.heightIn(min = NhaSpacing.space6),
        horizontalArrangement = arrangement,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarStack(
            members = voters,
            max = if (voters.size > ALL_VOTERS_SHOWN) ALL_VOTERS_SHOWN - 1 else ALL_VOTERS_SHOWN,
            ring = ring,
        )
        Text(
            text = voters.size.toString(),
            style = NhaTheme.typography.bodySm.copy(fontFeatureSettings = "tnum"),
            color = NhaTheme.colors.mutedForeground,
            maxLines = 1,
            softWrap = false,
        )
    }
}
