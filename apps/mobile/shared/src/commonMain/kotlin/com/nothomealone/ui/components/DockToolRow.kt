package com.nothomealone.ui.components

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** One of the tools in a [DockToolRow], named by its [label] for screen readers. */
class DockTool(
    val label: String,
    val icon: DrawableResource,
    /** Whether what is selected has it, such as bold; null for a tool that only acts, such as Undo. */
    val selected: Boolean? = null,
    val enabled: Boolean = true,
    val onClick: () -> Unit,
)

/**
 * The dock's row while the member writes a longer text in the screen itself: options at the left, the [tools] in the
 * field's place, the most used first, as they scroll sideways, and the [main] action, orange: a check that is done
 * writing. [toolsLabel] names the tools as a group. None of them takes the focus from the text, which would end its
 * selection.
 */
@Composable
fun DockToolRow(
    tools: List<DockTool>,
    toolsLabel: String,
    main: DockAction,
    modifier: Modifier = Modifier,
    onOptions: (() -> Unit)? = null,
) {
    DockRowLayout(modifier) {
        DockLeftPlace(onOptions)
        val scroll = rememberScrollState()
        Row(
            modifier =
                Modifier
                    .weight(1f)
                    .clip(ControlShape)
                    .background(DesignLook.fill)
                    .fadingWhereMore(scroll)
                    .horizontalScroll(scroll)
                    .semantics { contentDescription = toolsLabel },
        ) {
            tools.forEach { ToolButton(it) }
        }
        DockRoundButton(icon = main.icon, label = main.label, onClick = main.onClick, main = true)
    }
}

@Composable
private fun ToolButton(tool: DockTool) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val on = tool.selected == true
    UnstyledButton(
        onClick = tool.onClick,
        enabled = tool.enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            Modifier
                .focusProperties { canFocus = false }
                .size(NhaSpacing.controlLg)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(
                    when {
                        on -> colors.primary
                        pressed -> colors.accentPressed
                        else -> Color.Transparent
                    },
                ).semantics { if (tool.selected != null) selected = on },
    ) {
        Icon(
            icon = tool.icon,
            contentDescription = tool.label,
            tint =
                when {
                    !tool.enabled -> colors.disabledForeground
                    on -> colors.primaryForeground
                    else -> colors.foreground
                },
        )
    }
}

/** Fades the edge there is more behind, so the tools read as a row that goes on. */
private fun Modifier.fadingWhereMore(scroll: ScrollState): Modifier =
    graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen).drawWithContent {
        drawContent()
        val fade = NhaSpacing.space8.toPx()
        if (scroll.canScrollBackward) {
            drawRect(
                brush = Brush.horizontalGradient(listOf(Color.Transparent, Color.Black), startX = 0f, endX = fade),
                size = Size(fade, size.height),
                blendMode = BlendMode.DstIn,
            )
        }
        if (scroll.canScrollForward) {
            val start = size.width - fade
            drawRect(
                brush = Brush.horizontalGradient(listOf(Color.Black, Color.Transparent), startX = start, endX = size.width),
                topLeft = Offset(start, 0f),
                size = Size(fade, size.height),
                blendMode = BlendMode.DstIn,
            )
        }
    }
