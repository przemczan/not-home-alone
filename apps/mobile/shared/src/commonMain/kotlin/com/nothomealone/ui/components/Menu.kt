package com.nothomealone.ui.components

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.composeunstyled.AnchorAlignment
import com.composeunstyled.AnchorSide
import com.composeunstyled.DropdownMenuPanel
import com.composeunstyled.Text
import com.composeunstyled.UnstyledDropdownMenu
import com.composeunstyled.UnstyledDropdownMenuItem
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_ellipsis_vertical
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.mobile_catalogue_menu_archive
import com.nothomealone.resources.mobile_catalogue_menu_delete
import com.nothomealone.resources.mobile_catalogue_menu_rename
import com.nothomealone.resources.mobile_catalogue_menu_share
import com.nothomealone.resources.mobile_components_menu_more
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What a [Menu]'s content can hold: its [MenuItem]s. */
interface MenuScope

private object MenuScopeInstance : MenuScope

/**
 * A menu anchored to a control, for a top bar's overflow (docs/mobile-app/decisions/0015), on Unstyled
 * DropdownMenu: below the [anchor], aligned to its end, a raised panel of [MenuItem]s at least 220 dp
 * wide. It fades in while [expanded]; [onExpandedChange] is called with false when an item is picked,
 * on a tap outside, and on Back or Escape. The arrow keys move between items.
 */
@Composable
fun Menu(
    expanded: Boolean,
    onExpandedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    anchor: @Composable () -> Unit,
    content: @Composable MenuScope.() -> Unit,
) {
    val reducedMotion = NhaTheme.reducedMotion
    // The panel grows from the anchor's corner; no token covers an entrance scale, so it starts at 95%.
    val origin = TransformOrigin(pivotFractionX = 1f, pivotFractionY = 0f)
    val enter =
        if (reducedMotion) {
            EnterTransition.None
        } else {
            fadeIn(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) +
                scaleIn(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut), initialScale = 0.95f, transformOrigin = origin)
        }
    val exit =
        if (reducedMotion) {
            ExitTransition.None
        } else {
            fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn)) +
                scaleOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn), targetScale = 0.95f, transformOrigin = origin)
        }

    UnstyledDropdownMenu(
        expanded = expanded,
        onExpandedChange = onExpandedChange,
        modifier = modifier,
        side = AnchorSide.Bottom,
        alignment = AnchorAlignment.End,
        anchor = anchor,
        panel = {
            DropdownMenuPanel(
                enter = enter,
                exit = exit,
                // Unstyled closes on Escape through the window on desktop; the key handler keeps it in
                // Compose, where the panel or an item holds focus.
                modifier =
                    Modifier
                        .menuPanel()
                        .onKeyEvent { event ->
                            val isBack = event.key == Key.Escape || event.key == Key.Back
                            if (isBack && event.type == KeyEventType.KeyDown) onExpandedChange(false)
                            isBack
                        },
            ) {
                MenuScopeInstance.content()
            }
        },
    )
}

/**
 * A [Menu] behind the top bar's overflow button: an [IconButton] with the vertical ellipsis named
 * "More options", which opens and closes it.
 */
@Composable
fun OverflowMenu(
    expanded: Boolean,
    onExpandedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable MenuScope.() -> Unit,
) {
    Menu(
        expanded = expanded,
        onExpandedChange = onExpandedChange,
        modifier = modifier,
        anchor = {
            IconButton(
                icon = Res.drawable.ic_ellipsis_vertical,
                contentDescription = stringResource(Res.string.mobile_components_menu_more),
                onClick = { onExpandedChange(!expanded) },
            )
        },
        content = content,
    )
}

/**
 * A row of a [Menu], on Unstyled DropdownMenuItem: an optional [icon] and the [text], with an optional
 * [supportingText] under it, such as why it is disabled, at least 48 dp high, a button to screen readers.
 * Picking it calls [onClick] and closes the menu. [destructive] draws it in the danger text colour, for an
 * act such as Delete.
 */
@Composable
fun MenuScope.MenuItem(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: DrawableResource? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    supportingText: String? = null,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val hovered by interactionSource.collectIsHoveredAsState()
    val background =
        when {
            enabled && pressed -> colors.accentPressed
            enabled && hovered -> colors.rowHover
            else -> Color.Transparent
        }
    val textColor =
        when {
            !enabled -> colors.disabledForeground
            destructive -> colors.destructiveText
            else -> colors.foreground
        }
    val iconColor = if (enabled && !destructive) colors.mutedForeground else textColor

    UnstyledDropdownMenuItem(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interactionSource,
        indication = null,
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { role = Role.Button }
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(background),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space12).padding(horizontal = NhaSpacing.space4),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) {
                Icon(icon = icon, contentDescription = null, tint = iconColor)
            }
            if (supportingText == null) {
                Text(text = text, style = NhaTheme.typography.body, color = textColor)
            } else {
                Column(modifier = Modifier.padding(vertical = NhaSpacing.space2)) {
                    Text(text = text, style = NhaTheme.typography.body, color = textColor)
                    Text(text = supportingText, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
                }
            }
        }
    }
}

/** The menu panel's look: the raised surface with the card radius and floating shadow, as wide as its widest item. */
@Composable
private fun Modifier.menuPanel(): Modifier {
    val shape = RoundedCornerShape(NhaRadius.lg)
    return this
        .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
        // 220 dp, the design's narrowest menu; no spacing token is that wide.
        .widthIn(min = 220.dp)
        .width(IntrinsicSize.Max)
        .clip(shape)
        .background(NhaTheme.colors.popover)
        .padding(vertical = NhaSpacing.space1Point5)
}

/** The menu as drawn, without its behaviour: [Menu]'s panel with [content], for the catalogue to draw in place. */
@Composable
internal fun MenuSurface(
    modifier: Modifier = Modifier,
    content: @Composable MenuScope.() -> Unit,
) {
    Column(modifier = modifier.menuPanel()) { MenuScopeInstance.content() }
}

/** An open list menu, as on the design's boards: three acts and Delete. */
@Composable
internal fun MenuSamples() {
    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.TopEnd) {
        MenuSurface {
            MenuItem(stringResource(Res.string.mobile_catalogue_menu_rename), onClick = {}, icon = Res.drawable.ic_pencil)
            MenuItem(stringResource(Res.string.mobile_catalogue_menu_share), onClick = {}, icon = Res.drawable.ic_share_2)
            MenuItem(stringResource(Res.string.mobile_catalogue_menu_archive), onClick = {}, icon = Res.drawable.ic_archive)
            MenuItem(
                stringResource(Res.string.mobile_catalogue_menu_delete),
                onClick = {},
                icon = Res.drawable.ic_trash_2,
                destructive = true,
            )
        }
    }
}

@Preview
@Composable
private fun MenuPreview() {
    ComponentPreview { MenuSamples() }
}
