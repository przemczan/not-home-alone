package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_avatar_anna
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_avatar_ola
import com.nothomealone.resources.mobile_catalogue_avatar_tomek
import com.nothomealone.resources.mobile_components_avatar_stack_and_more
import com.nothomealone.resources.mobile_components_avatar_stack_overflow
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** One member of an [AvatarStack]: what an [Avatar] takes. */
data class AvatarStackMember(
    val name: String,
    val color: NhaMemberColor,
    val photoUrl: String? = null,
)

/**
 * Up to [max] overlapping avatars on Foundation, each with a [ring] in the colour behind them, then "+N" for
 * the rest: who an item is shared with, or who has seen a message. Screen readers hear it as one
 * description listing the names, and how many more there are.
 */
@Composable
fun AvatarStack(
    members: List<AvatarStackMember>,
    modifier: Modifier = Modifier,
    max: Int = 3,
    size: AvatarSize = AvatarSize.Xs,
    ring: Color = NhaTheme.colors.card,
) {
    val shown = members.take(max.coerceAtLeast(0))
    val hidden = members.size - shown.size
    val names = shown.joinToString(separator = ", ") { it.name }
    val description =
        if (hidden > 0) pluralStringResource(Res.plurals.mobile_components_avatar_stack_and_more, hidden, names, hidden) else names

    Row(
        modifier = modifier.clearAndSetSemantics { contentDescription = description },
        horizontalArrangement = Arrangement.spacedBy(-NhaSpacing.space1Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        shown.forEach { member ->
            Avatar(
                name = member.name,
                color = member.color,
                size = size,
                photoUrl = member.photoUrl,
                modifier =
                    Modifier.drawBehind {
                        drawCircle(color = ring, radius = this.size.minDimension / 2 + NhaSpacing.space0Point5.toPx())
                    },
            )
        }
        if (hidden > 0) {
            Text(
                text = stringResource(Res.string.mobile_components_avatar_stack_overflow, hidden.toString()),
                style = NhaTheme.typography.label,
                color = NhaTheme.colors.mutedForeground,
                // Undoes the 6 dp overlap, then the design's 2 dp gap and 6 dp padding before the number.
                modifier = Modifier.padding(start = NhaSpacing.space3Point5, end = NhaSpacing.space1Point5),
            )
        }
    }
}

/** A stack with more members than it shows, and one that shows them all. */
@Composable
internal fun AvatarStackSamples() {
    val colors = NhaTheme.colors.members
    val anna = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_anna), colors.blue)
    val tomek = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_tomek), colors.orange)
    val jan = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_jan), colors.green)
    val ola = AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_ola), colors.pink)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        AvatarStack(members = listOf(anna, tomek, jan, ola))
        AvatarStack(members = listOf(anna, tomek), size = AvatarSize.Sm)
    }
}

@Preview
@Composable
private fun AvatarStackPreview() {
    ComponentPreview { AvatarStackSamples() }
}
