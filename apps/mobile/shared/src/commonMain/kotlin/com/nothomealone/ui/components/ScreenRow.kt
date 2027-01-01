package com.nothomealone.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.mobile_components_menu_more
import com.nothomealone.resources.mobile_components_row_opens_in_browser
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/** From this font scale up there is no room at a row's end: its value goes under the title (ui-guidelines.md, section 10). */
internal const val LARGE_TEXT_SCALE = 1.5f

/** Whether the text is so large that parts side by side go under each other. */
internal val largeText: Boolean
    @Composable get() = LocalDensity.current.fontScale >= LARGE_TEXT_SCALE

/** Over and under what a row holds. */
private val RowVerticalPadding = NhaSpacing.space2

/** How a [ScreenRow]'s title stands out from the others. */
enum class RowEmphasis {
    /** Like any other. */
    Plain,

    /** Not seen yet: a chat with new messages. */
    New,

    /** Ticked off: struck through and quiet. */
    Done,

    /** Out of use, such as a disabled account: quiet, and its second line says why. */
    Off,

    /** Something is wrong with it, such as a file that wasn't sent: its second line says what, in red. */
    Wrong,

    /** About to go, such as a file deleted once the form is saved: struck through, and its second line says so in red. */
    Leaving,
}

/** The line before a row's text that says whose it is: filled in a member's colour, or [hollow] in an outside calendar's. */
class RowBar(
    val color: Color,
    val hollow: Boolean = false,
)

/** A small icon at a row's end that says one thing more about it, such as that an assistant added it; its [label] is spoken. */
class RowMark(
    val icon: DrawableResource,
    val label: String,
)

/** What swiping a row to the right does: the row's main action, which a tap on its circle does too. */
class RowSwipe(
    /** Names the act for screen readers, which offer it as the row's action, such as "Mark as bought". */
    val label: String,
    val icon: DrawableResource,
    val onSwipe: () -> Unit,
)

/**
 * A row of a screen's list, and of a list in the dock's panel (docs/mobile-app/ui-guidelines.md, sections 3
 * and 8): a 44 dp [lead] slot, kept when it is empty so every row's text starts on the same line, the [title]
 * and a [supporting] line, each cut to one line, and the [value] and [trailing] at the end. It has no border and no divider.
 *
 * A tap opens it ([onClick]), holding it opens its options ([onOptions]), which the dots must offer too, and a
 * [swipe] to the right does its main action. A [bar] before the text says whose it is, and a [supportingLead], such as a
 * small icon, starts the supporting line. A [detail] is a third line, quiet whatever the [emphasis], for what still holds,
 * such as when a calendar that didn't update last did.
 * A [progress], from 0 to 1, is a bar under the words, which must say the same, as screen readers skip it.
 * A [mark] stands before both, for what isn't said in words, such as that an assistant added it.
 * A search marks the letters it found, [titleMarks] and [supportingMarks].
 * At large text the value goes under the title. A [strongValue] is what the row is about, as an amount.
 * Words that are sentences, such as a notification's, may take more [titleLines] and [supportingLines].
 * While rows are picked to act on together, [picked] says whether this one is, with a check at its end (section 3).
 * With [wrap] both texts show in full on as many lines as they need, as in an explanation, whose [lead] stands at its top.
 */
@Composable
fun ScreenRow(
    title: String,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    value: String? = null,
    strongValue: Boolean = false,
    lead: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    mark: RowMark? = null,
    emphasis: RowEmphasis = RowEmphasis.Plain,
    detail: String? = null,
    progress: Float? = null,
    bar: RowBar? = null,
    supportingLead: (@Composable () -> Unit)? = null,
    swipe: RowSwipe? = null,
    titleMarks: List<IntRange> = emptyList(),
    supportingMarks: List<IntRange> = emptyList(),
    titleLines: Int = 1,
    supportingLines: Int = 1,
    wrap: Boolean = false,
    picked: Boolean? = null,
    onOptions: (() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
) {
    SwipeRight(swipe, modifier) {
        RowBox(
            minHeight = if (supporting != null) NhaSpacing.space16 else NhaSpacing.space14,
            shape = RectangleShape,
            onClick = onClick,
            onOptions = onOptions,
            modifier = Modifier.swipeAction(swipe).then(if (picked == null) Modifier else Modifier.semantics { selected = picked }),
            verticalAlignment = if (wrap && supporting != null) Alignment.Top else Alignment.CenterVertically,
        ) {
            LeadSlot { lead?.invoke() }
            RowWords(
                title = title,
                supporting = supporting,
                value = value,
                emphasis = emphasis,
                detail = detail,
                progress = progress,
                titleLines = titleLines,
                supportingLines = supportingLines,
                wrap = wrap,
                bar = bar,
                supportingLead = supportingLead,
                titleMarks = titleMarks,
                supportingMarks = supportingMarks,
            )
            if (mark != null) {
                Icon(
                    icon = mark.icon,
                    contentDescription = mark.label,
                    size = NhaSpacing.space4Point5,
                    tint = NhaTheme.colors.subtleForeground,
                    modifier = Modifier.align(Alignment.CenterVertically),
                )
            }
            RowValue(value, Modifier.align(Alignment.CenterVertically), strong = strongValue)
            if (trailing != null) Box(modifier = Modifier.align(Alignment.CenterVertically)) { trailing() }
            if (picked != null) PickedCheck(picked, Modifier.align(Alignment.CenterVertically))
        }
    }
}

/** The check of a picked row. Its place is kept while not [picked], so the value beside it stays still. */
@Composable
private fun PickedCheck(
    picked: Boolean,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.size(NhaSpacing.space5)) {
        // The row says it is picked, so the check isn't read too.
        if (picked) Icon(Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.foreground)
    }
}

/**
 * An option in the dock's panel: an [icon], its [text] and, for one that opens a choice, the [value] chosen
 * now, or what shows it in [trailing], such as the people picked. A [destructive] one, such as Delete, is red
 * and comes last. One not [enabled] says why in [supporting]. The one the dock's arrow does ([arrowDoes]) is filled, with
 * that arrow at its end; the arrow's own label says it to screen readers.
 */
@Composable
fun OptionRow(
    text: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    value: String? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    arrowDoes: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    val color = if (destructive) NhaTheme.colors.destructiveText else NhaTheme.colors.foreground
    RowBox(
        minHeight = NhaSpacing.space13,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onClick,
        onOptions = null,
        modifier = modifier,
        enabled = enabled,
        filled = arrowDoes,
    ) {
        LeadSlot { Icon(icon = icon, contentDescription = null, tint = color) }
        RowWords(title = text, supporting = supporting, value = value, color = color, wrap = true)
        RowValue(value)
        trailing?.invoke()
        if (arrowDoes) Icon(Res.drawable.ic_arrow_up, contentDescription = null, size = NhaSpacing.space5, tint = color)
    }
}

/**
 * One thing known about what the panel shows, such as an event's place: an [icon] and its [text], whole however
 * long, over a [supporting] line that says what it is. One that opens something ([onClick]) has an arrow at its end,
 * another one when it [opensWeb]. While [busy], as when the app is getting it, a spinner stands in for the icon.
 */
@Composable
fun DetailRow(
    text: String,
    icon: DrawableResource,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    opensWeb: Boolean = false,
    iconTint: Color = NhaTheme.colors.foreground,
    busy: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    RowBox(
        minHeight = NhaSpacing.space13,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onClick,
        onOptions = null,
        modifier = modifier,
    ) {
        LeadSlot {
            if (busy) {
                Spinner(
                    size = SpinnerSize.Small,
                    contentDescription = null,
                )
            } else {
                Icon(icon, contentDescription = null, tint = iconTint)
            }
        }
        RowWords(title = text, supporting = supporting, value = null, wrap = true)
        if (onClick != null) RowArrow(opensWeb)
    }
}

/** A word at a row's end that says what it is, such as the family's Home, after its [icon]. At large text give the row the word as its value. */
@Composable
fun RowTag(
    text: String,
    icon: DrawableResource,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.mutedForeground)
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground, maxLines = 1)
    }
}

/** The arrow at the end of a row that opens something in the app, or on the web. */
@Composable
internal fun RowArrow(opensWeb: Boolean = false) =
    Icon(
        icon = if (opensWeb) Res.drawable.ic_external_link else Res.drawable.ic_chevron_right,
        contentDescription = if (opensWeb) stringResource(Res.string.mobile_components_row_opens_in_browser) else null,
        size = NhaSpacing.space5,
        tint = NhaTheme.colors.subtleForeground,
    )

/**
 * One of a long set to pick from, such as the lists: its [text] over a [supporting] line, with a check at its end
 * while [picked] (docs/mobile-app/ui-guidelines.md, section 4). An [icon] or a [lead], such as a member's avatar,
 * goes before the text. A short set is chips instead. One not [enabled] can't be picked now, as when enough are.
 * With [wrap] its words are never cut, for a choice that must be read whole.
 */
@Composable
fun PickRow(
    text: String,
    picked: Boolean,
    onPick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    icon: DrawableResource? = null,
    lead: (@Composable () -> Unit)? = null,
    enabled: Boolean = true,
    wrap: Boolean = false,
) {
    RowBox(
        minHeight = if (supporting != null) NhaSpacing.space16 else NhaSpacing.space13,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onPick,
        onOptions = null,
        modifier = modifier.semantics { selected = picked },
        enabled = enabled,
    ) {
        if (lead != null) {
            // The text already says it, as beside a member's name.
            LeadSlot { Box(modifier = Modifier.clearAndSetSemantics {}) { lead() } }
        } else if (icon != null) {
            LeadSlot { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) }
        }
        RowWords(title = text, supporting = supporting, value = null, wrap = wrap || largeText)
        // The row says it is picked, so the check isn't read too.
        if (picked) Icon(icon = Res.drawable.ic_check, contentDescription = null, tint = NhaTheme.colors.foreground)
    }
}

/** A row's icon in the lead slot, on a grey tile; [accent] tints it for what is new or today, and a [colour] as picked for it, such as a note's. */
@Composable
fun LeadTile(
    icon: DrawableResource,
    modifier: Modifier = Modifier,
    accent: Boolean = false,
    colour: NhaMemberColor? = null,
) {
    val colors = NhaTheme.colors
    val (background, content) =
        when {
            colour != null -> colour.subtle to colour.foreground
            accent -> colors.brandSubtle to colors.brandSubtleForeground
            else -> DesignLook.fill to colors.foreground
        }
    LeadSquare(background, modifier) { Icon(icon = icon, contentDescription = null, tint = content) }
}

/** An [emoji] someone picked for what the row is about, such as a reward, in the place of a [LeadTile]'s icon. Screen readers skip it. */
@Composable
fun LeadEmoji(
    emoji: String,
    modifier: Modifier = Modifier,
) = LeadSquare(DesignLook.fill, modifier.clearAndSetSemantics {}) { Text(text = emoji, fontSize = emojiSize()) }

@Composable
private fun LeadSquare(
    background: Color,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    Box(
        modifier =
            modifier
                .size(NhaSpacing.controlMd)
                .background(background, RoundedCornerShape(NhaRadius.lead)),
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** When a row's event is, in the lead slot: its [start] over its [end]. */
@Composable
fun LeadTime(
    start: String,
    modifier: Modifier = Modifier,
    end: String? = null,
) {
    Column(modifier = modifier) {
        Text(
            text = start,
            style = NhaTheme.typography.bodySm,
            fontWeight = NhaFontWeight.weightSemibold,
            color = NhaTheme.colors.foreground,
            softWrap = false,
        )
        if (end != null) Text(text = end, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.subtleForeground, softWrap = false)
    }
}

/**
 * The 44 dp slot before a row's text. A 48 dp touch target, such as a tick's, reaches a little past its sides and
 * into the row's padding above and below, so it doesn't make the row higher; a time at large text makes the slot
 * grow rather than overlap the title.
 */
@Composable
internal fun LeadSlot(content: @Composable () -> Unit) {
    Box(
        modifier =
            Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints.copy(minWidth = 0))
                val slot = NhaSpacing.controlMd.roundToPx()
                val width = if (placeable.width > NhaSpacing.controlLg.roundToPx()) placeable.width else slot
                val touchTarget = MinimumTouchTarget.roundToPx()
                val isTouchTarget = placeable.width == touchTarget && placeable.height == touchTarget
                val reach = if (isTouchTarget) RowVerticalPadding.roundToPx() else 0
                layout(width, placeable.height - reach * 2) { placeable.placeRelative((width - placeable.width) / 2, -reach) }
            },
    ) { content() }
}

/** In line with the words of the row above, as its progress: past its side, its lead slot and the gap. */
@Composable
internal fun Modifier.underRowWords(): Modifier = padding(start = DesignLook.sidePadding + NhaSpacing.controlMd + NhaSpacing.space3Point5)

/** A row's frame, shared by the list's rows and the panel's options: its height, its padding, tap and hold. A [filled] one stands out. */
@Composable
internal fun RowBox(
    minHeight: Dp,
    shape: Shape,
    onClick: (() -> Unit)?,
    onOptions: (() -> Unit)?,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    filled: Boolean = false,
    verticalAlignment: Alignment.Vertical = Alignment.CenterVertically,
    content: @Composable RowScope.() -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val background =
        when {
            pressed && filled -> NhaTheme.colors.accentPressed
            pressed || filled -> DesignLook.fill
            else -> Color.Transparent
        }
    val options = stringResource(Res.string.mobile_components_menu_more)
    val tap =
        if (onClick == null && onOptions == null) {
            Modifier.semantics(mergeDescendants = true) {}
        } else {
            Modifier.nhaFocusRing(interactionSource, shape).combinedClickable(
                interactionSource = interactionSource,
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onLongClickLabel = options.takeIf { onOptions != null },
                onLongClick = onOptions,
                onClick = onClick ?: onOptions ?: {},
            )
        }
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .then(tap)
                .background(background, shape)
                .heightIn(min = minHeight)
                .padding(horizontal = DesignLook.sidePadding, vertical = RowVerticalPadding),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = verticalAlignment,
        content = content,
    )
}

/** A row's title with its lines under it: the supporting one and, at large text, the value, then its [progress]. */
@Composable
internal fun RowScope.RowWords(
    title: String,
    supporting: String?,
    value: String?,
    emphasis: RowEmphasis = RowEmphasis.Plain,
    detail: String? = null,
    progress: Float? = null,
    color: Color = NhaTheme.colors.foreground,
    titleLines: Int = 1,
    supportingLines: Int = 1,
    wrap: Boolean = false,
    bar: RowBar? = null,
    supportingLead: (@Composable () -> Unit)? = null,
    titleMarks: List<IntRange> = emptyList(),
    supportingMarks: List<IntRange> = emptyList(),
) {
    val colors = NhaTheme.colors
    val struck = emphasis == RowEmphasis.Done || emphasis == RowEmphasis.Leaving
    val weight: FontWeight =
        when (emphasis) {
            RowEmphasis.Plain, RowEmphasis.Off, RowEmphasis.Wrong, RowEmphasis.Leaving -> NhaFontWeight.weightMedium
            RowEmphasis.New -> NhaFontWeight.weightSemibold
            RowEmphasis.Done -> NhaFontWeight.weightRegular
        }
    val lineColor =
        when (emphasis) {
            RowEmphasis.New -> colors.foreground
            RowEmphasis.Wrong, RowEmphasis.Leaving -> colors.destructiveText
            RowEmphasis.Plain, RowEmphasis.Done, RowEmphasis.Off -> colors.mutedForeground
        }
    val lines = if (wrap) Int.MAX_VALUE else 1
    Column(modifier = Modifier.weight(1f).then(if (bar != null) Modifier.rowBar(bar) else Modifier)) {
        Text(
            text = marked(title, titleMarks),
            style =
                DesignLook.rowTitle.copy(textDecoration = if (struck) TextDecoration.LineThrough else null),
            fontWeight = weight,
            color =
                when (emphasis) {
                    RowEmphasis.Done -> colors.subtleForeground
                    RowEmphasis.Off, RowEmphasis.Leaving -> colors.mutedForeground
                    RowEmphasis.Plain, RowEmphasis.New, RowEmphasis.Wrong -> color
                },
            maxLines = if (wrap) Int.MAX_VALUE else titleLines,
            overflow = TextOverflow.Ellipsis,
        )
        if (supporting != null) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                supportingLead?.invoke()
                RowLine(marked(supporting, supportingMarks), lineColor, if (wrap) Int.MAX_VALUE else supportingLines)
            }
        }
        if (detail != null) RowLine(AnnotatedString(detail), colors.mutedForeground, lines)
        if (value != null && largeText) RowLine(AnnotatedString(value), lineColor, lines)
        if (progress != null) {
            Box(modifier = Modifier.padding(top = NhaSpacing.space1Point5, bottom = NhaSpacing.space0Point5).clearAndSetSemantics {}) {
                ProgressBar(progress = progress, variant = ProgressBarVariant.Strong, size = ProgressBarSize.Large)
            }
        }
    }
}

@Composable
private fun RowLine(
    text: AnnotatedString,
    color: Color,
    maxLines: Int,
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = color, maxLines = maxLines, overflow = TextOverflow.Ellipsis)
}

/** [text] with the letters a search found set off, the [marks]. */
@Composable
private fun marked(
    text: String,
    marks: List<IntRange>,
): AnnotatedString {
    val mark = SpanStyle(color = NhaTheme.colors.foreground, background = DesignLook.fill, fontWeight = NhaFontWeight.weightSemibold)
    return AnnotatedString(text, marks.map { AnnotatedString.Range(mark, it.first, it.last + 1) })
}

/** A row's value at its end, on at most half the room so the title keeps its own; at large text [RowWords] shows it under the title instead. */
@Composable
internal fun RowValue(
    value: String?,
    modifier: Modifier = Modifier,
    strong: Boolean = false,
) {
    if (value == null || largeText) return
    Text(
        text = value,
        style = NhaTheme.typography.bodySm,
        fontWeight = if (strong) NhaFontWeight.weightSemibold else null,
        color = if (strong) NhaTheme.colors.foreground else NhaTheme.colors.subtleForeground,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier =
            modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints.copy(maxWidth = constraints.maxWidth / 2))
                layout(placeable.width, placeable.height) { placeable.place(0, 0) }
            },
    )
}

/** [bar] in the gap before the row's text and as high as it: 3 dp wide, or 6 dp of outline when hollow. */
private fun Modifier.rowBar(bar: RowBar): Modifier =
    drawBehind {
        val filledWidth = NhaSpacing.space0Point5.toPx() + NhaSpacing.spacePx.toPx()
        val width = if (bar.hollow) NhaSpacing.space1Point5.toPx() else filledWidth
        val inset = NhaSpacing.space0Point5.toPx()
        val line = if (bar.hollow) OutsideOutlineWidth.toPx() else 0f
        // An outline is drawn half on either side of its shape, so the shape shrinks by half of it.
        drawRoundRect(
            color = bar.color,
            topLeft = Offset(filledWidth - NhaSpacing.space3Point5.toPx() + line / 2, inset + line / 2),
            size = Size(width - line, size.height - inset * 2 - line),
            cornerRadius = CornerRadius((width - line) / 2),
            style = if (bar.hollow) Stroke(line) else Fill,
        )
    }

/** Offers [swipe] as an action of the row itself, the element screen readers stop at. */
private fun Modifier.swipeAction(swipe: RowSwipe?): Modifier =
    if (swipe == null) {
        this
    } else {
        semantics {
            customActions =
                listOf(
                    CustomAccessibilityAction(swipe.label) {
                        swipe.onSwipe()
                        true
                    },
                )
        }
    }

/** Drags the row right; let go past the threshold it does [swipe], and the row slides back. */
@Composable
private fun SwipeRight(
    swipe: RowSwipe?,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    if (swipe == null) {
        Box(modifier = modifier.fillMaxWidth()) { content() }
        return
    }
    val offset = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val reducedMotion = NhaTheme.reducedMotion
    val threshold = with(LocalDensity.current) { NhaSpacing.space24.toPx() }
    val current by rememberUpdatedState(swipe)
    val moved by remember { derivedStateOf { offset.value > 0f } }
    val colors = NhaTheme.colors
    val surface = if (LocalDesignSurface.current == DesignSurface.Dock) colors.popover else colors.page
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .background(if (moved) colors.primary else Color.Transparent)
                .draggable(
                    state = rememberDraggableState { delta -> scope.launch { offset.snapTo((offset.value + delta).coerceAtLeast(0f)) } },
                    orientation = Orientation.Horizontal,
                    onDragStopped = {
                        if (offset.value >= threshold) current.onSwipe()
                        if (reducedMotion) offset.snapTo(0f) else offset.animateTo(0f)
                    },
                ),
        contentAlignment = Alignment.CenterStart,
    ) {
        if (moved) {
            Box(
                modifier = Modifier.padding(start = DesignLook.sidePadding).width(NhaSpacing.controlMd),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon = swipe.icon, contentDescription = null, tint = colors.primaryForeground)
            }
        }
        Box(
            modifier =
                Modifier
                    .offset { IntOffset(offset.value.roundToInt(), 0) }
                    .background(if (moved) surface else Color.Transparent),
        ) { content() }
    }
}
