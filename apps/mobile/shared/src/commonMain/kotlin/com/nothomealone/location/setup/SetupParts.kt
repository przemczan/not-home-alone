package com.nothomealone.location.setup

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * Where the member is in the steps (the design's `.step`): [label], such as "Step 2 of 4" or "Optional", and a bar
 * for each of [count] numbered steps, the first [done] filled; no bars for an optional step ([count] 0).
 */
@Composable
internal fun StepProgress(
    label: String,
    done: Int,
    count: Int,
) {
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Text(text = label, style = NhaTheme.typography.caption, color = NhaTheme.colors.mutedForeground)
        if (count > 0) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                repeat(count) { index ->
                    val colour = if (index < done) NhaTheme.colors.brand else NhaTheme.colors.muted
                    Box(modifier = Modifier.weight(1f).height(BAR_HEIGHT).background(colour, RoundedCornerShape(NhaRadius.full)))
                }
            }
        }
    }
}

/** The step's picture (the design's `.art`): its [icon] on a brand tile. */
@Composable
internal fun StepArt(icon: DrawableResource) {
    Box(
        modifier = Modifier.size(NhaSpacing.space16).background(NhaTheme.colors.brandSubtle, RoundedCornerShape(NhaRadius.xl)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space8, tint = NhaTheme.colors.brandSubtleForeground)
    }
}

/** One point of an explanation (the design's `.pts`): its [icon], [title] in bold and [body] under it. */
@Composable
internal fun StepPoint(
    icon: DrawableResource,
    title: String,
    body: String,
) {
    Row(
        modifier = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.mutedForeground)
        TitleAndHint(title = title, hint = body, modifier = Modifier.weight(1f))
    }
}

/**
 * One line of a checklist (the design's `.checklist`): ticked once [done], else an empty circle, with its [title],
 * its [hint], and [onOpen]'s Open button where the app can open its screen.
 */
@Composable
internal fun ChecklistRow(
    title: String,
    hint: String,
    done: Boolean,
    openLabel: String,
    onOpen: (() -> Unit)? = null,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, RoundedCornerShape(NhaRadius.md))
                .padding(NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Tick(done)
        TitleAndHint(title = title, hint = hint, modifier = Modifier.weight(1f).semantics(mergeDescendants = true) {})
        if (onOpen != null) Button(text = openLabel, onClick = onOpen, variant = ButtonVariant.Secondary)
    }
}

@Composable
private fun Tick(done: Boolean) {
    val colors = NhaTheme.colors
    val modifier = Modifier.size(NhaSpacing.space6)
    if (done) {
        Box(modifier = modifier.background(colors.success, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space4, tint = colors.primaryForeground)
        }
    } else {
        Box(modifier = modifier.border(TICK_BORDER, colors.borderStrong, CircleShape))
    }
}

@Composable
private fun TitleAndHint(
    title: String,
    hint: String,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
        Text(text = title, style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
        Text(text = hint, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}

private val BAR_HEIGHT = NhaSpacing.space1
private val TICK_BORDER = NhaSpacing.space0Point5
