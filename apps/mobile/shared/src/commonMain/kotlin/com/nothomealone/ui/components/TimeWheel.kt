package com.nothomealone.ui.components

import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.max
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_time_wheel_from
import com.nothomealone.resources.mobile_catalogue_time_wheel_to
import com.nothomealone.resources.mobile_components_time_wheel_hour
import com.nothomealone.resources.mobile_components_time_wheel_labelled_hour
import com.nothomealone.resources.mobile_components_time_wheel_labelled_minute
import com.nothomealone.resources.mobile_components_time_wheel_minute
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/**
 * A 24-hour time picker of our own, as on the quiet hours sheet (`.acct-wheel`): an hour column and a
 * minute column, side by side with a ":" between them. Each column is a scrollable list of values
 * (hours 0–23; minutes 0 to 59 in steps of [minuteStep]) showing three rows, which snaps to the band
 * behind the middle row; the value in the band is the chosen one, in semibold foreground, the others
 * in the subtle foreground. When a drag or fling settles, the centred values are reported through
 * [onTimeChange]. The lists end at their first and last values; they don't wrap around.
 *
 * The wheel is controlled: [hour] and [minute] are what it shows, and changing them scrolls the
 * columns there (a jump under reduced motion). A [minute] off the step shows the step below it.
 * Rows are 48 dp, or the values' line height at large font scales, so nothing clips; the columns are
 * 56 dp wide, or wider for large text. The wheel takes the width it is given, the band spanning it and
 * the columns centred in it. An optional [label] shows above, centred, in the label style.
 *
 * Each column is one adjustable value for screen readers: named "Hour" or "Minute" (after the
 * [label], as "From, hour"), with the value as its state and a progress range of its values, so
 * TalkBack's swipe up or down (scroll forward or backward) and set progress change it by one hour or
 * one [minuteStep], stopping at the ends. A focused column takes the Up and Down arrow keys too, as
 * Android's NumberPicker does: Down moves to the next value, Up to the one before.
 */
@Composable
fun TimeWheel(
    hour: Int,
    minute: Int,
    onTimeChange: (hour: Int, minute: Int) -> Unit,
    modifier: Modifier = Modifier,
    minuteStep: Int = 5,
    label: String? = null,
) {
    require(minuteStep in 1..30 && 60 % minuteStep == 0) { "The minute step must divide an hour, not $minuteStep" }
    val minutes = remember(minuteStep) { (0 until 60 step minuteStep).toList() }
    val hourIndex = hour.coerceIn(0, HOURS.lastIndex)
    val minuteIndex = (minute.coerceIn(0, 59) / minuteStep)
    val currentHour by rememberUpdatedState(HOURS[hourIndex])
    val currentMinute by rememberUpdatedState(minutes[minuteIndex])

    val colors = NhaTheme.colors
    val density = LocalDensity.current
    val valueStyle = wheelValueStyle()
    val measurer = rememberTextMeasurer()
    val measured = remember(valueStyle, density) { measurer.measure("00", valueStyle).size }
    val rowHeight = with(density) { max(MinimumTouchTarget, measured.height.toDp()) }
    val columnWidth = with(density) { max(NhaSpacing.space14, measured.width.toDp() + NhaSpacing.space2 * 2) }

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        if (label != null) {
            // The columns' names already start with the label, so screen readers skip it here.
            Text(
                text = label,
                style = NhaTheme.typography.label,
                color = colors.foreground,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().clearAndSetSemantics {},
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().wheelBand(rowHeight),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            WheelColumn(
                values = HOURS,
                selectedIndex = hourIndex,
                onSelect = { onTimeChange(HOURS[it], currentMinute) },
                description =
                    if (label == null) {
                        stringResource(Res.string.mobile_components_time_wheel_hour)
                    } else {
                        stringResource(Res.string.mobile_components_time_wheel_labelled_hour, label)
                    },
                rowHeight = rowHeight,
                width = columnWidth,
                valueStyle = valueStyle,
            )
            Text(
                text = ":",
                style = valueStyle,
                color = colors.foreground,
                modifier = Modifier.width(NhaSpacing.space3).clearAndSetSemantics {},
            )
            WheelColumn(
                values = minutes,
                selectedIndex = minuteIndex,
                onSelect = { onTimeChange(currentHour, minutes[it]) },
                description =
                    if (label == null) {
                        stringResource(Res.string.mobile_components_time_wheel_minute)
                    } else {
                        stringResource(Res.string.mobile_components_time_wheel_labelled_minute, label)
                    },
                rowHeight = rowHeight,
                width = columnWidth,
                valueStyle = valueStyle,
            )
        }
    }
}

private val HOURS: List<Int> = (0..23).toList()

private fun twoDigits(value: Int): String = value.toString().padStart(2, '0')

/** The style of a wheel's values: 20 sp semibold with tabular figures, centred. */
@Composable
internal fun wheelValueStyle(): TextStyle =
    NhaTheme.typography.body.copy(
        fontSize = NhaFontSize.textXl,
        fontWeight = NhaFontWeight.weightSemibold,
        fontFeatureSettings = "tnum",
        textAlign = TextAlign.Center,
    )

/** The band behind a wheel's middle row, [rowHeight] high, across the whole width. */
@Composable
internal fun Modifier.wheelBand(rowHeight: Dp): Modifier {
    val band = NhaTheme.colors.accentPressed
    return drawBehind {
        val height = rowHeight.toPx()
        drawRoundRect(
            color = band,
            topLeft = Offset(0f, (size.height - height) / 2),
            size = Size(size.width, height),
            cornerRadius = CornerRadius(NhaRadius.md.toPx()),
        )
    }
}

/**
 * One column: three rows of [rowHeight], padded by a row at each end so the first and last values can
 * sit in the middle. It snaps to the middle row and reports the index there when a gesture settles.
 * Each value shows as [label] gives it, two digits by default; screen readers hear the label as the
 * column's state. Put it on a [wheelBand].
 */
@Composable
internal fun WheelColumn(
    values: List<Int>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    description: String,
    rowHeight: Dp,
    width: Dp,
    valueStyle: TextStyle,
    label: (Int) -> String = ::twoDigits,
    enabled: Boolean = true,
) {
    val colors = NhaTheme.colors
    val reducedMotion = NhaTheme.reducedMotion
    val state = rememberLazyListState(initialFirstVisibleItemIndex = selectedIndex)
    val currentSelected by rememberUpdatedState(selectedIndex)
    val currentOnSelect by rememberUpdatedState(onSelect)
    val centred by remember(state) { derivedStateOf { state.centredIndex() } }

    // Only a drag or fling ends in the fling behaviour, so scrolling to a new value from outside
    // never reports an in-between value.
    val snapping = rememberSnapFlingBehavior(state, SnapPosition.Center)
    val flingBehavior =
        remember(snapping, state) {
            object : FlingBehavior {
                override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
                    val left = with(snapping) { performFling(initialVelocity) }
                    val settled = state.centredIndex()
                    if (settled != currentSelected) currentOnSelect(settled)
                    return left
                }
            }
        }

    LaunchedEffect(selectedIndex, reducedMotion) {
        if (state.centredIndex() != selectedIndex || state.firstVisibleItemScrollOffset != 0) {
            if (reducedMotion) state.scrollToItem(selectedIndex) else state.animateScrollToItem(selectedIndex)
        }
    }

    val lastIndex = values.lastIndex

    fun step(by: Int) {
        val target = (currentSelected + by).coerceIn(0, lastIndex)
        if (enabled && target != currentSelected) currentOnSelect(target)
    }

    val interactionSource = remember { MutableInteractionSource() }
    Box(
        modifier =
            Modifier
                .size(width = width, height = rowHeight * VISIBLE_ROWS)
                .nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.md))
                .onKeyEvent { event ->
                    if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                    when (event.key) {
                        Key.DirectionDown -> step(1).let { true }
                        Key.DirectionUp -> step(-1).let { true }
                        else -> false
                    }
                }.focusable(interactionSource = interactionSource)
                .clearAndSetSemantics {
                    contentDescription = description
                    if (!enabled) disabled()
                    stateDescription = label(values[selectedIndex])
                    progressBarRangeInfo =
                        ProgressBarRangeInfo(
                            current = selectedIndex.toFloat(),
                            range = 0f..lastIndex.toFloat(),
                            steps = (lastIndex - 1).coerceAtLeast(0),
                        )
                    setProgress { target ->
                        val index = target.roundToInt().coerceIn(0, lastIndex)
                        if (enabled && index != currentSelected) currentOnSelect(index)
                        enabled
                    }
                },
    ) {
        LazyColumn(
            state = state,
            flingBehavior = flingBehavior,
            userScrollEnabled = enabled,
            contentPadding = PaddingValues(vertical = rowHeight),
            modifier = Modifier.nestedScroll(KeepsScroll).fillMaxWidth().height(rowHeight * VISIBLE_ROWS),
        ) {
            items(values.size) { index ->
                val isCentred = index == centred
                Box(modifier = Modifier.fillMaxWidth().height(rowHeight), contentAlignment = Alignment.Center) {
                    Text(
                        text = label(values[index]),
                        style = valueStyle,
                        fontWeight = if (isCentred) NhaFontWeight.weightSemibold else NhaFontWeight.weightRegular,
                        color = if (isCentred) colors.foreground else colors.subtleForeground,
                    )
                }
            }
        }
    }
}

private const val VISIBLE_ROWS = 3

/** Turning a wheel past its first or last value stops there, rather than pull down the panel or sheet it is in. */
private val KeepsScroll =
    object : NestedScrollConnection {
        override fun onPostScroll(
            consumed: Offset,
            available: Offset,
            source: NestedScrollSource,
        ): Offset = available

        override suspend fun onPostFling(
            consumed: Velocity,
            available: Velocity,
        ): Velocity = available
    }

/**
 * The index of the item in the middle row. The content padding is one row, so the item at the top
 * of the content area, scrolled by less than half its height, is the one in the middle.
 */
private fun LazyListState.centredIndex(): Int {
    val itemSize = layoutInfo.visibleItemsInfo.firstOrNull()?.size ?: 0
    val past = itemSize > 0 && firstVisibleItemScrollOffset * 2 > itemSize
    val lastIndex = (layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
    return (firstVisibleItemIndex + if (past) 1 else 0).coerceAtMost(lastIndex)
}

/** From 22:00 and To 07:00 side by side, as on the quiet hours sheet. */
@Composable
internal fun TimeWheelSamples() {
    var from by remember { mutableIntStateOf(22 * 60) }
    var to by remember { mutableIntStateOf(7 * 60) }
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        TimeWheel(
            hour = from / 60,
            minute = from % 60,
            onTimeChange = { hour, minute -> from = hour * 60 + minute },
            label = stringResource(Res.string.mobile_catalogue_time_wheel_from),
            modifier = Modifier.weight(1f),
        )
        TimeWheel(
            hour = to / 60,
            minute = to % 60,
            onTimeChange = { hour, minute -> to = hour * 60 + minute },
            label = stringResource(Res.string.mobile_catalogue_time_wheel_to),
            modifier = Modifier.weight(1f),
        )
    }
}

@Preview
@Composable
private fun TimeWheelPreview() {
    ComponentPreview { TimeWheelSamples() }
}
