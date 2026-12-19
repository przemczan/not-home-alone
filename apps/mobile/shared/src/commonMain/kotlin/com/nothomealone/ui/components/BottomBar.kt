package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.takeOrElse
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_ellipsis
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_catalogue_bottom_bar_calendar
import com.nothomealone.resources.mobile_catalogue_bottom_bar_chat
import com.nothomealone.resources.mobile_catalogue_bottom_bar_more
import com.nothomealone.resources.mobile_catalogue_bottom_bar_new_messages
import com.nothomealone.resources.mobile_catalogue_bottom_bar_shopping
import com.nothomealone.resources.mobile_catalogue_bottom_bar_today
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.floor

// The design's tab pill is 56 × 30 dp; no spacing token is 30.
private val PillHeight = 30.dp

// The font size every tab's label of a bar is drawn at; unspecified outside a BottomBar.
private val LocalBottomBarLabelSize = compositionLocalOf { TextUnit.Unspecified }

// Whether the tabs are composed only to measure what each needs across; see BottomBar.
private val LocalBottomBarProbe = staticCompositionLocalOf { false }

// The label sizes are rounded down to quarter sp steps, so a label that just fits still fits once drawn.
private const val LABEL_SIZE_STEPS_PER_SP = 4

private enum class BottomBarSlot { Probe, Bar }

/**
 * The app's bottom navigation bar, on Foundation: the card colour with a hairline above, holding a
 * [BottomBarTab] for each destination. It is stateless: the caller says which tab is selected. The
 * row is at least 64 dp and grows with the font scale.
 *
 * Every tab's label is drawn at one size: the font scale's size when all labels fit their tabs on one
 * line, else the largest size at which they all fit, down to their size at 100% and no further
 * (docs/mobile-app/decisions/0014). The bar lays its tabs out once at full size, unseen, to find it.
 *
 * The bar pads [windowInsets] itself, the navigation bar or gesture area by default, so screens draw
 * edge to edge and the card colour runs down under the gesture handle.
 */
@Composable
fun BottomBar(
    modifier: Modifier = Modifier,
    windowInsets: WindowInsets = WindowInsets.navigationBars,
    content: @Composable RowScope.() -> Unit,
) {
    val colors = NhaTheme.colors
    val hairline = colors.border
    SubcomposeLayout(
        modifier =
            modifier
                .background(colors.card)
                .drawBehind {
                    val y = NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.windowInsetsPadding(windowInsets),
    ) { constraints ->
        val full = NhaFontSize.textSm
        // The tabs as bare widths at full size, never placed: their widest label decides the size of all of them.
        val probe =
            subcompose(BottomBarSlot.Probe) {
                CompositionLocalProvider(LocalBottomBarProbe provides true) {
                    Row(modifier = Modifier.clearAndSetSemantics {}, content = content)
                }
            }.first()
        // A Row's intrinsic width is what its weighted tabs need to each fit their content, so the
        // labels all fit at full size times the bar's width over it.
        val needed = probe.maxIntrinsicWidth(Constraints.Infinity)
        val fit = if (constraints.hasBoundedWidth && needed > constraints.maxWidth) constraints.maxWidth.toFloat() / needed else 1f
        val smallest = full.value / fontScale.coerceAtLeast(1f)
        val size = (floor(full.value * fit * LABEL_SIZE_STEPS_PER_SP) / LABEL_SIZE_STEPS_PER_SP).coerceIn(smallest, full.value).sp
        val bar =
            subcompose(BottomBarSlot.Bar) {
                CompositionLocalProvider(LocalBottomBarLabelSize provides size) {
                    Row(
                        modifier =
                            Modifier
                                .heightIn(min = NhaSpacing.bottomBarHeight)
                                // Every tab as tall as the tallest, so all of them fill the bar.
                                .height(IntrinsicSize.Min),
                        content = content,
                    )
                }
            }.first()
                .measure(constraints)
        layout(bar.width, bar.height) { bar.place(0, 0) }
    }
}

/**
 * One destination of a [BottomBar], on Unstyled Button with the tab role: its [icon] in a pill and
 * its 14 sp [label] below. The [selected] tab has the Ember subtle pill and a semibold label, and
 * screen readers announce it as selected.
 *
 * The [badge], a [Count] or a [Dot], sits at the pill's top end. The tab reads as one item, badge
 * included: a Count says its number; a Dot is decorative, so give it a description of its own, such
 * as `Dot(Modifier.semantics { contentDescription = "New messages" })`.
 *
 * The label stays on one line at every font scale and is never cut: the bar grows taller with it
 * (docs/mobile-app/decisions/0014). Five tabs at 200% can't all fit their labels at full size, so the
 * [BottomBar] shrinks every tab's label to one size at which they all fit, down to their size at 100%.
 */
@Composable
fun RowScope.BottomBarTab(
    selected: Boolean,
    onClick: () -> Unit,
    icon: DrawableResource,
    label: String,
    modifier: Modifier = Modifier,
    badge: (@Composable () -> Unit)? = null,
) {
    if (LocalBottomBarProbe.current) {
        BottomBarTabProbe(label = label, modifier = modifier)
        return
    }
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val pillColor =
        when {
            selected -> colors.brandSubtle
            pressed -> colors.accentPressed
            else -> Color.Transparent
        }

    UnstyledButton(
        onClick = onClick,
        role = Role.Tab,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(vertical = NhaSpacing.space1),
        modifier =
            modifier
                .weight(1f)
                .fillMaxHeight()
                .semantics { this.selected = selected },
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        ) {
            Box(
                modifier =
                    Modifier
                        .size(width = NhaSpacing.space14, height = PillHeight)
                        .nhaFocusRing(interactionSource, CircleShape)
                        .background(pillColor, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon = icon, contentDescription = null, tint = if (selected) colors.brandSubtleForeground else colors.mutedForeground)
                if (badge != null) {
                    Box(modifier = Modifier.align(Alignment.TopStart).badgeAnchor()) { badge() }
                }
            }
            BottomBarLabel(label = label, selected = selected)
        }
    }
}

// The label at the size its BottomBar chose for all its tabs, on one line and never cut, with a small
// gap to its neighbours.
@Composable
private fun BottomBarLabel(
    label: String,
    selected: Boolean,
) {
    BasicText(
        text = label,
        modifier = Modifier.padding(horizontal = NhaSpacing.space1),
        style = bottomBarLabelStyle(selected, LocalBottomBarLabelSize.current.takeOrElse { NhaFontSize.textSm }),
        maxLines = 1,
        softWrap = false,
        overflow = TextOverflow.Visible,
    )
}

// What a tab needs across, its pill or its label at full size with its gap, while its BottomBar
// finds the labels' size. The label is measured semibold, as when selected, so which tab is selected
// doesn't change the size of them all. It holds no text, so the bar's semantics hold each label once.
@Composable
private fun RowScope.BottomBarTabProbe(
    label: String,
    modifier: Modifier,
) {
    val textMeasurer = rememberTextMeasurer()
    val labelWidth =
        with(LocalDensity.current) {
            textMeasurer
                .measure(
                    text = label,
                    style = bottomBarLabelStyle(selected = true, fontSize = NhaFontSize.textSm),
                    maxLines = 1,
                    softWrap = false,
                ).size
                .width
                .toDp()
        }
    Spacer(modifier = modifier.weight(1f).width(maxOf(NhaSpacing.space14, labelWidth + NhaSpacing.space1 * 2)))
}

@Composable
private fun bottomBarLabelStyle(
    selected: Boolean,
    fontSize: TextUnit,
): TextStyle {
    val colors = NhaTheme.colors
    return NhaTheme.typography.label.copy(
        fontSize = fontSize,
        fontWeight = if (selected) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
        color = if (selected) colors.foreground else colors.mutedForeground,
        textAlign = TextAlign.Center,
    )
}

// Places the badge's start 32 dp into the pill and its vertical centre 6 dp below the pill's top, as
// the design places both the Count and the Dot.
private fun Modifier.badgeAnchor(): Modifier =
    layout { measurable, constraints ->
        val placeable = measurable.measure(constraints.copy(minWidth = 0, minHeight = 0))
        layout(0, 0) {
            placeable.place(NhaSpacing.space8.roundToPx(), NhaSpacing.space1Point5.roundToPx() - placeable.height / 2)
        }
    }

/** The app's five destinations as on the design: Today selected, a count on Shopping and a dot on Chat. */
@Composable
internal fun BottomBarSamples() {
    val newMessages = stringResource(Res.string.mobile_catalogue_bottom_bar_new_messages)
    BottomBar(modifier = Modifier.fillMaxWidth()) {
        BottomBarTab(
            selected = true,
            onClick = {},
            icon = Res.drawable.ic_house,
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_today),
        )
        BottomBarTab(
            selected = false,
            onClick = {},
            icon = Res.drawable.ic_shopping_cart,
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_shopping),
            badge = { Count(count = 3) },
        )
        BottomBarTab(
            selected = false,
            onClick = {},
            icon = Res.drawable.ic_calendar,
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_calendar),
        )
        BottomBarTab(
            selected = false,
            onClick = {},
            icon = Res.drawable.ic_message_circle,
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_chat),
            badge = { Dot(Modifier.semantics { contentDescription = newMessages }) },
        )
        BottomBarTab(
            selected = false,
            onClick = {},
            icon = Res.drawable.ic_ellipsis,
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_more),
        )
    }
}

@Preview
@Composable
private fun BottomBarPreview() {
    ComponentPreview { BottomBarSamples() }
}
