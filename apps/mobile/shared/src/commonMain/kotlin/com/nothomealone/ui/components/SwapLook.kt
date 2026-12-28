package com.nothomealone.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left_right
import com.nothomealone.resources.ic_grip_vertical
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** How a tile, or a tab, looks in an edit mode where they are swapped (docs/mobile-app/ui-guidelines.md, section 8). */
enum class SwapLook(
    internal val corner: DrawableResource? = null,
    internal val contentAlpha: Float = 1f,
) {
    CanMove(corner = Res.drawable.ic_grip_vertical),

    /** Isn't part of what is edited. */
    Stays(corner = Res.drawable.ic_lock),

    /** Can move, and its place is kept for one that is away. */
    Kept(corner = Res.drawable.ic_grip_vertical),

    /** Tapped, so the next tap swaps it. */
    Picked(corner = Res.drawable.ic_x),

    /** Swaps with the one picked or lifted. */
    CanSwap(corner = Res.drawable.ic_arrow_left_right),

    /** Doesn't swap with the one picked or lifted. */
    CannotSwap,

    /** Under the lifted one: letting go swaps the two. */
    Under(corner = Res.drawable.ic_arrow_left_right, contentAlpha = 0.3f),

    /** Where the lifted one came from. */
    Left(contentAlpha = 0f),

    /** Where the lifted one came from, showing the one that would come here. */
    LeftForOther,
}

/** The icon and the name of a tile. */
class SwapFace(
    val label: String,
    val icon: DrawableResource,
)

/** A tile or a tab in an edit mode where they are swapped. */
class SwapPlace(
    val look: SwapLook,
    /** What a screen reader says: its name, where it is and what a tap does. */
    val spoken: String,
    /** Its swaps in the screen reader's own menu. */
    val actions: List<CustomAccessibilityAction> = emptyList(),
    /** What shows here instead of its own face, while another is about to come. */
    val face: SwapFace? = null,
    val enabled: Boolean = true,
    /** Which swap brought it here, as a number that grows, so it settles in once; null for none. */
    val landed: Int? = null,
    /** It was moved by a tap or a screen reader, whose focus goes with it. */
    val keepsFocus: Boolean = false,
)

/** A tile or a tab in an edit mode, with its look and corner around the [content]; one that stays is no button. */
@Composable
internal fun SwapPlaceBox(
    place: SwapPlace,
    onClick: () -> Unit,
    size: SwapPlaceSize,
    modifier: Modifier = Modifier,
    content: @Composable (color: Color) -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val control =
        if (place.look == SwapLook.Stays) {
            Modifier.clearAndSetSemantics { contentDescription = place.spoken }
        } else {
            Modifier
                .keptFocus(place)
                // A tap keeps the focus here for a screen reader only: the ring is for a keyboard.
                .then(
                    if (LocalInputModeManager.current.inputMode == InputMode.Keyboard) {
                        Modifier.nhaFocusRing(interactionSource, RoundedCornerShape(size.radius))
                    } else {
                        Modifier
                    },
                ).semantics {
                    contentDescription = place.spoken
                    selected = place.look == SwapLook.Picked
                    customActions = place.actions
                }.clickable(
                    interactionSource = interactionSource,
                    indication = null,
                    enabled = place.enabled && place.look != SwapLook.CannotSwap,
                    role = Role.Button,
                    onClick = onClick,
                )
        }
    Box(modifier = modifier.settlingIn(place.landed).then(control).swapLook(place.look, size.radius)) {
        Box(
            modifier =
                Modifier
                    .align(Alignment.Center)
                    .graphicsLayer { alpha = place.look.contentAlpha }
                    .clearAndSetSemantics {},
        ) {
            content(contentColor(place.look))
        }
        place.look.corner?.let {
            Icon(
                icon = it,
                contentDescription = null,
                size = size.cornerIcon,
                tint = cornerColor(place.look),
                modifier = Modifier.align(Alignment.TopEnd).padding(size.cornerPadding(place.look)),
            )
        }
    }
}

/** The measures of a tile, and of the smaller tab. */
internal enum class SwapPlaceSize(
    val radius: Dp,
    val cornerIcon: Dp,
    private val cornerInset: Dp,
    /** From the end, for one that stays: a tab that does is so narrow that its lock would touch its icon. */
    private val lockInset: Dp,
) {
    Tile(
        radius = NhaRadius.xl,
        cornerIcon = NhaSpacing.space4,
        cornerInset = NhaSpacing.space1Point5,
        lockInset = NhaSpacing.space1Point5,
    ),
    Tab(
        radius = NhaRadius.lg,
        cornerIcon = NhaSpacing.space3,
        cornerInset = NhaSpacing.space1,
        lockInset = NhaSpacing.spacePx,
    ),
    ;

    fun cornerPadding(look: SwapLook): PaddingValues =
        PaddingValues(top = cornerInset, end = if (look == SwapLook.Stays) lockInset else cornerInset)
}

/** The lifted tile's own look, over the panel and lighter than it in the dark. */
@Composable
internal fun LiftedSwapFace(face: SwapFace) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.xl)
    Column(
        modifier =
            Modifier
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .background(if (colors.popover.luminance() < DARK_BELOW) colors.accentPressed else colors.popover, shape)
                .border(CanSwapOutline, colors.primary, shape)
                .sizeIn(minWidth = LiftedWidth, minHeight = NhaSpacing.space18)
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1, Alignment.CenterVertically),
    ) {
        Icon(icon = face.icon, contentDescription = null, tint = colors.foreground)
        Text(text = face.label, style = NhaTheme.typography.label, color = colors.foreground, maxLines = 1)
    }
}

@Composable
private fun contentColor(look: SwapLook): Color =
    when (look) {
        SwapLook.Picked -> NhaTheme.colors.primaryForeground
        SwapLook.Stays, SwapLook.CannotSwap -> NhaTheme.colors.subtleForeground
        SwapLook.Left, SwapLook.LeftForOther -> NhaTheme.colors.mutedForeground
        else -> NhaTheme.colors.foreground
    }

@Composable
private fun cornerColor(look: SwapLook): Color =
    when (look) {
        SwapLook.CanMove, SwapLook.Kept, SwapLook.Stays -> NhaTheme.colors.subtleForeground
        else -> contentColor(look)
    }

@Composable
private fun Modifier.swapLook(
    look: SwapLook,
    radius: Dp,
): Modifier {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(radius)
    return when (look) {
        SwapLook.CanMove -> background(DesignLook.fill, shape).border(CanMoveOutline, colors.input, shape)
        SwapLook.Stays -> this
        SwapLook.Kept -> background(DesignLook.fill, shape).dashedBorder(CanSwapOutline, colors.input, radius)
        SwapLook.Picked -> background(colors.primary, shape)
        SwapLook.CanSwap -> background(DesignLook.fill, shape).border(CanSwapOutline, colors.primary, shape)
        SwapLook.CannotSwap -> background(DesignLook.fill, shape)
        SwapLook.Under -> background(colors.accentPressed, shape).border(UnderOutline, colors.primary, shape)
        SwapLook.Left, SwapLook.LeftForOther -> border(CanMoveOutline, colors.border, shape)
    }
}

private fun Modifier.dashedBorder(
    width: Dp,
    color: Color,
    radius: Dp,
): Modifier =
    drawBehind {
        val line = width.toPx()
        val dash = DashLength.toPx()
        drawRoundRect(
            color = color,
            topLeft = Offset(line / 2, line / 2),
            size = Size(size.width - line, size.height - line),
            cornerRadius = CornerRadius(radius.toPx() - line / 2),
            style = Stroke(width = line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash))),
        )
    }

/** The focus stays with the tile that was picked, where a swap put it, also when no keyboard is used. */
@Composable
private fun Modifier.keptFocus(place: SwapPlace): Modifier {
    if (!place.keepsFocus) return this
    val focus = remember { FocusRequester() }
    LaunchedEffect(focus, place.landed) { focus.requestFocus() }
    return focusRequester(focus).focusProperties { canFocus = true }
}

/** Once for each swap, the tile settles into its place; at once with reduced motion. */
@Composable
private fun Modifier.settlingIn(landed: Int?): Modifier {
    val still = landed == null || NhaTheme.reducedMotion
    val share = remember(landed) { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(share) { share.animateTo(1f, tween(NhaDuration.durationBase, easing = NhaEasing.easeSheet)) }
    return graphicsLayer {
        val scale = lerp(SETTLES_FROM_SCALE, 1f, share.value)
        scaleX = scale
        scaleY = scale
        alpha = lerp(SETTLES_FROM_ALPHA, 1f, share.value)
    }
}

private const val DARK_BELOW = 0.5f
private const val SETTLES_FROM_SCALE = 0.9f
private const val SETTLES_FROM_ALPHA = 0.5f

private val CanMoveOutline = 1.5.dp
private val CanSwapOutline = NhaSpacing.space0Point5
private val UnderOutline = 3.dp
private val DashLength = NhaSpacing.space1Point5
private val LiftedWidth = 84.dp
