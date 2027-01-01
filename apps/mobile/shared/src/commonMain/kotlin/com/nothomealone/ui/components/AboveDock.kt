package com.nothomealone.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.Role
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * The one step a screen offers next, floating just above its [Dock] at the end, where it covers no title's start,
 * such as "Jump to a category" or "128 new".
 */
class DockNextStep(
    val text: String,
    val icon: DrawableResource,
    val onClick: () -> Unit,
)

/**
 * The place just above the dock, for one thing at a time: the [snackbar], else the [nextStep]. It tells
 * [onNextStepHeight] the height a next step takes, and 0 once the screen has none ([hasNextStep]).
 */
@Composable
internal fun AboveDock(
    snackbar: SnackbarHostState?,
    nextStep: DockNextStep?,
    hasNextStep: Boolean,
    onNextStepHeight: (Int) -> Unit,
) {
    if (snackbar != null) SnackbarTimeout(snackbar)
    LaunchedEffect(hasNextStep) { if (!hasNextStep) onNextStepHeight(0) }
    val reducedMotion = NhaTheme.reducedMotion
    AnimatedContent(
        targetState = snackbar?.currentSnackbar ?: nextStep,
        transitionSpec = { snackbarMotion(reducedMotion) },
        contentAlignment = Alignment.BottomCenter,
        // A next step whose words change, such as a count, stays where it is.
        contentKey = { if (it is DockNextStep) DockNextStep::class else it },
    ) { shown ->
        when (shown) {
            is SnackbarData -> {
                Snackbar(
                    message = shown.message,
                    actionLabel = shown.actionLabel,
                    onAction = shown::performAction,
                    modifier = Modifier.padding(bottom = NhaSpacing.space2Point5),
                )
            }

            is DockNextStep -> {
                NextStepPill(shown, Modifier.onSizeChanged { onNextStepHeight(it.height) })
            }
        }
    }
}

/** The shape of what floats above the dock: round while it holds one line. */
internal val FloatingShape = RoundedCornerShape(NhaRadius.dock - NhaSpacing.space1Point5)

@Composable
private fun NextStepPill(
    nextStep: DockNextStep,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Box(
        // In line with the dock's right place.
        modifier = modifier.fillMaxWidth().padding(end = NhaSpacing.space2, bottom = NhaSpacing.space2Point5),
        contentAlignment = Alignment.CenterEnd,
    ) {
        UnstyledButton(
            onClick = nextStep.onClick,
            role = Role.Button,
            interactionSource = interactionSource,
            contentPadding =
                PaddingValues(
                    start = NhaSpacing.space3Point5,
                    end = NhaSpacing.space4Point5,
                    top = NhaSpacing.space1,
                    bottom = NhaSpacing.space1,
                ),
            modifier =
                Modifier
                    .heightIn(min = NhaSpacing.controlLg)
                    .floatingShadow()
                    .nhaFocusRing(interactionSource, FloatingShape)
                    .clip(FloatingShape)
                    .background(if (pressed) colors.primaryPressed else colors.primary),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(icon = nextStep.icon, contentDescription = null, size = NhaSpacing.space4Point5, tint = colors.primaryForeground)
                Text(
                    text = nextStep.text,
                    style = DesignLook.status,
                    fontWeight = NhaFontWeight.weightSemibold,
                    color = colors.primaryForeground,
                )
            }
        }
    }
}

@Composable
internal fun Modifier.floatingShadow(): Modifier =
    then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(FloatingShape, shadow) })
