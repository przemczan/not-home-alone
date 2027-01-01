package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

/** The title is what the card is for, so it isn't cut to one line as a row's is. */
private const val TITLE_LINES = 2

/**
 * The next event on Today, the only card in the app (docs/mobile-app/ui-guidelines.md, section 1): how soon
 * it is ([startsIn], such as "In 49 minutes"), its [title] on up to two lines, then its time and place ([details]) and who takes part,
 * or in their place the [mark] of the outside calendar it comes from.
 */
@Composable
fun NextEventCard(
    startsIn: String,
    title: String,
    details: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    members: List<AvatarStackMember> = emptyList(),
    mark: (@Composable () -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.xl)
    val background = if (pressed) colors.accentPressed else DesignLook.fill
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space2, bottom = NhaSpacing.space1Point5)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(background),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space4Point5)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    icon = Res.drawable.ic_clock,
                    contentDescription = null,
                    size = NhaSpacing.space4,
                    tint = colors.brandSubtleForeground,
                )
                Text(
                    text = startsIn,
                    style = NhaTheme.typography.bodySm,
                    fontWeight = NhaFontWeight.weightSemibold,
                    color = colors.brandSubtleForeground,
                )
            }
            Text(
                text = title,
                style = NhaTheme.typography.pageTitle.copy(fontSize = NhaFontSize.text2xl),
                color = colors.foreground,
                maxLines = TITLE_LINES,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = NhaSpacing.space2Point5),
            )
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space1),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = details,
                    style = DesignLook.status,
                    color = colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (members.isNotEmpty()) AvatarStack(members = members, ring = background)
                mark?.invoke()
            }
        }
    }
}
