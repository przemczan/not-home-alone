package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.calendar.view.TimedBlock
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.calendar.view.timedBlocksOn
import com.nothomealone.members.Member
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_cake
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.tappable
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.stringResource

/** An hour's height on the grid. */
private val HOUR_HEIGHT = 48.dp

/** Room above midnight, so its label isn't cut. */
private val GRID_TOP = 10.dp

private const val HOURS_IN_DAY = 24
private const val MINUTES_IN_HOUR = 60
private val ALL_DAY_HEIGHT = 28.dp
private val MIN_BLOCK_HEIGHT = 20.dp
private val FADE_WIDTH = 14.dp

/**
 * The Week and Day views' grid (design 10.2, 10.3) for [days]: on the Week, a header per day, today filled,
 * whose tap opens that day ([onOpenDay]); the all-day items above the hours ([AllDayStrip]); and the hours,
 * scrolled at first to [firstHour], with each timed item an [EventBlock] side by side with those it overlaps,
 * and on [today] the accent line at [now]. A tap on an empty hour calls [onEmptySlot] with its start, when
 * given (with edit).
 */
@Composable
fun TimeGrid(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    members: Map<String, Member>,
    today: LocalDate,
    now: LocalDateTime,
    firstHour: Int,
    onEvent: (ViewEvent) -> Unit,
    onOpenDay: (LocalDate) -> Unit,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val detailed = days.size == 1
    val gutter = rememberHourGutter()
    Column(modifier = modifier.fillMaxSize()) {
        if (!detailed) WeekHeader(days = days, today = today, gutter = gutter, onOpenDay = onOpenDay)
        AllDayStrip(days = days, events = events, members = members, gutter = gutter, onEvent = onEvent)
        val firstPx = with(LocalDensity.current) { (HOUR_HEIGHT * firstHour.coerceIn(0, HOURS_IN_DAY - 1)).roundToPx() }
        Column(modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState(firstPx))) {
            Hours(days, events, members, now.takeIf { it.date == today && it.date in days }, detailed, gutter, onEvent, onEmptySlot)
        }
    }
}

/**
 * The hours' column on the left: as wide as an hour's label at the user's text size, with room either side,
 * so a large text size never wraps its last digit. Every label is as wide, as the clock font is monospaced.
 */
@Composable
private fun rememberHourGutter(): Dp {
    val measurer = rememberTextMeasurer()
    val style = hourLabelStyle()
    val density = LocalDensity.current
    return remember(measurer, style, density) {
        val label = measurer.measure(clockText(LocalTime(0, 0)), style, softWrap = false, maxLines = 1)
        with(density) { label.size.width.toDp() } + NhaSpacing.space1 * 2
    }
}

@Composable
private fun hourLabelStyle(): TextStyle = NhaTheme.typography.mono.copy(lineHeight = NhaTheme.typography.mono.fontSize)

/** Each day's short weekday over its number; today's is filled in the accent. Tapping one opens the day. */
@Composable
private fun WeekHeader(
    days: List<LocalDate>,
    today: LocalDate,
    gutter: Dp,
    onOpenDay: (LocalDate) -> Unit,
) {
    val colors = NhaTheme.colors
    Row(modifier = Modifier.fillMaxWidth()) {
        Spacer(modifier = Modifier.width(gutter))
        days.forEach { day ->
            val isToday = day == today
            Column(
                modifier =
                    Modifier
                        .weight(1f)
                        .tappable { onOpenDay(day) }
                        .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1Point5)
                        .testTag("calendar-day-header-$day"),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
            ) {
                Text(
                    text = stringResource(shortWeekday(day.dayOfWeek)),
                    style = NhaTheme.typography.bodySm,
                    color = if (isToday) colors.brandSubtleForeground else colors.subtleForeground,
                )
                Box(
                    modifier = Modifier.size(32.dp).then(if (isToday) Modifier.background(colors.brand, CircleShape) else Modifier),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = day.day.toString(),
                        style = NhaTheme.typography.body.copy(fontWeight = if (isToday) FontWeight.SemiBold else FontWeight.Medium),
                        color = if (isToday) colors.brandForeground else colors.foreground,
                    )
                }
            }
        }
    }
}

/**
 * The all-day items and birthdays above the hours, over a hairline: on the Day view as rows, whole; on the
 * Week view a slim tag in each day's column, a birthday's only its cake.
 */
@Composable
fun AllDayStrip(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    members: Map<String, Member>,
    gutter: Dp,
    onEvent: (ViewEvent) -> Unit,
    modifier: Modifier = Modifier,
) {
    val byDay = days.map { day -> eventsOn(events.filter { it.allDay }, day) }
    if (byDay.all { it.isEmpty() }) return
    val hairline = NhaTheme.colors.border
    val strip =
        modifier
            .fillMaxWidth()
            .drawBehind {
                val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
            }
    if (days.size == 1) {
        Column(
            modifier =
                strip.padding(
                    start = gutter + NhaSpacing.space1,
                    end = NhaSpacing.space2,
                    top = NhaSpacing.space1,
                    bottom = NhaSpacing.space2,
                ),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            byDay.single().forEach { event -> EventRow(event = event, day = days.single(), members = members, onClick = onEvent) }
        }
        return
    }
    Row(modifier = strip.padding(top = NhaSpacing.space1, bottom = NhaSpacing.space1Point5)) {
        Spacer(modifier = Modifier.width(gutter))
        byDay.forEach { dayEvents ->
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                dayEvents.forEach { event -> AllDayTag(event = event, onClick = { onEvent(event) }) }
            }
        }
    }
}

@Composable
private fun AllDayTag(
    event: ViewEvent,
    onClick: () -> Unit,
) {
    val colour = eventColour(event.colour)
    val title = viewEventTitle(event)
    Box(
        modifier =
            Modifier
                .padding(horizontal = 1.dp)
                .fillMaxWidth()
                .height(ALL_DAY_HEIGHT)
                .eventTint(colour, bar = 3.dp, radius = NhaRadius.md)
                .tappable(onClick)
                .semantics { contentDescription = title }
                .testTag("calendar-event-${event.key}")
                .padding(start = 3.dp + NhaSpacing.space1, end = NhaSpacing.space0Point5),
        contentAlignment = Alignment.CenterStart,
    ) {
        if (event.birthday) {
            Icon(icon = Res.drawable.ic_cake, contentDescription = null, size = NhaSpacing.space4, tint = colour.foreground)
        } else {
            FadedLine(text = title, colour = colour.foreground, fade = colour.subtle)
        }
    }
}

/** One line of text that fades out at the right edge rather than breaking mid-word, for a narrow column. */
@Composable
private fun FadedLine(
    text: String,
    colour: Color,
    fade: Color,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm.copy(fontWeight = FontWeight.Medium),
        color = colour,
        maxLines = 1,
        softWrap = false,
        overflow = TextOverflow.Clip,
        modifier =
            modifier.fillMaxWidth().drawWithContent {
                drawContent()
                val width = FADE_WIDTH.toPx()
                drawRect(
                    brush = Brush.horizontalGradient(listOf(fade.copy(alpha = 0f), fade), startX = size.width - width, endX = size.width),
                    topLeft = Offset(size.width - width, 0f),
                    size = Size(width, size.height),
                )
            },
    )
}

/** The day's 24 hours, the items placed on them, the now line, and the empty hours' taps. */
@Composable
private fun Hours(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    members: Map<String, Member>,
    now: LocalDateTime?,
    detailed: Boolean,
    gutter: Dp,
    onEvent: (ViewEvent) -> Unit,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
) {
    val colors = NhaTheme.colors
    BoxWithConstraints(
        modifier =
            Modifier
                .fillMaxWidth()
                .height(GRID_TOP + HOUR_HEIGHT * HOURS_IN_DAY)
                .testTag("calendar-time-grid")
                .hourLines(columns = if (detailed) 0 else days.size, gutter = gutter, line = colors.borderSubtle)
                .then(
                    if (onEmptySlot == null) {
                        Modifier
                    } else {
                        Modifier.pointerInput(days, gutter, onEmptySlot) {
                            detectTapGestures { tap ->
                                // The hours' labels are no day's.
                                if (tap.x < gutter.toPx()) return@detectTapGestures
                                val hour = ((tap.y - GRID_TOP.toPx()) / HOUR_HEIGHT.toPx()).toInt().coerceIn(0, HOURS_IN_DAY - 1)
                                val column = ((tap.x - gutter.toPx()) / ((size.width - gutter.toPx()) / days.size)).toInt()
                                days.getOrNull(column)?.let { day -> onEmptySlot(LocalDateTime(day, LocalTime(hour, 0))) }
                            }
                        }
                    },
                ),
    ) {
        val columnWidth = (maxWidth - gutter) / days.size
        HourLabels(gutter)
        days.forEachIndexed { index, day ->
            timedBlocksOn(events, day).forEach { block ->
                val left = if (detailed) gutter + NhaSpacing.space1 else gutter + columnWidth * index + 1.dp
                val width = if (detailed) maxWidth - gutter - NhaSpacing.space3 else columnWidth - 2.dp
                val blockWidth = width / block.columns
                EventBlock(
                    block = block,
                    members = members,
                    detailed = detailed,
                    onClick = { onEvent(block.event) },
                    modifier =
                        Modifier
                            .offset(x = left + blockWidth * block.column, y = GRID_TOP + minutesHeight(block.startMinute) + 1.dp)
                            .width(blockWidth - if (block.columns > 1) 1.dp else 0.dp)
                            .height(maxOf(minutesHeight(block.endMinute - block.startMinute) - 2.dp, MIN_BLOCK_HEIGHT)),
                )
            }
        }
        if (now != null) {
            NowLine(y = GRID_TOP + minutesHeight(now.hour * MINUTES_IN_HOUR + now.minute), gutter = gutter, colour = colors.indicator)
        }
    }
}

private fun minutesHeight(minutes: Int): Dp = HOUR_HEIGHT * minutes / MINUTES_IN_HOUR

/** The hours' hairlines across, and on the Week a hairline between each of the [columns] days. */
private fun Modifier.hourLines(
    columns: Int,
    gutter: Dp,
    line: Color,
): Modifier =
    drawBehind {
        val width = NhaBorderWidth.borderWidth.toPx()
        val top = GRID_TOP.toPx()
        val hour = HOUR_HEIGHT.toPx()
        for (h in 0 until HOURS_IN_DAY) {
            drawLine(line, Offset(0f, top + h * hour), Offset(size.width, top + h * hour), width)
        }
        val gutterPx = gutter.toPx()
        val column = (size.width - gutterPx) / columns.coerceAtLeast(1)
        for (c in 0 until columns) {
            val x = gutterPx + c * column
            drawLine(line, Offset(x, top), Offset(x, size.height), width)
        }
    }

@Composable
private fun HourLabels(gutter: Dp) {
    val background = NhaTheme.colors.background
    for (hour in 0 until HOURS_IN_DAY) {
        Text(
            text = clockText(LocalTime(hour, 0)),
            style = hourLabelStyle(),
            color = NhaTheme.colors.subtleForeground,
            softWrap = false,
            maxLines = 1,
            modifier =
                Modifier
                    .offset(y = GRID_TOP + HOUR_HEIGHT * hour - 9.dp)
                    .width(gutter)
                    .background(background)
                    .padding(start = NhaSpacing.space1),
        )
    }
}

/**
 * A timed item on the grid, in its first participant's colour: on the Week only its title, fading out at the
 * edge; on the Day its title whole, then its times, people and place.
 */
@Composable
fun EventBlock(
    block: TimedBlock,
    members: Map<String, Member>,
    detailed: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val event = block.event
    val colour = eventColour(event.colour)
    val title = viewEventTitle(event)
    Box(
        modifier =
            modifier
                .eventTint(colour, bar = 3.dp, radius = NhaRadius.md)
                .tappable(onClick)
                .testTag("calendar-event-${event.key}"),
    ) {
        if (detailed) {
            Column(
                modifier =
                    Modifier.fillMaxSize().padding(
                        start = 3.dp + NhaSpacing.space1Point5,
                        end = NhaSpacing.space1Point5,
                        top = NhaSpacing.space1,
                    ),
            ) {
                Text(
                    text = title,
                    style = NhaTheme.typography.bodySm.copy(fontWeight = FontWeight.SemiBold),
                    color = colour.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = viewEventDetails(event, members, times = viewEventTimes(event)),
                    style = NhaTheme.typography.bodySm,
                    color = colour.foreground,
                )
            }
        } else {
            Box(
                modifier =
                    Modifier.fillMaxHeight().padding(start = 3.dp + NhaSpacing.space1, top = NhaSpacing.space1).semantics {
                        contentDescription =
                            title
                    },
            ) {
                FadedLine(text = title, colour = colour.foreground, fade = colour.subtle)
            }
        }
    }
}

/** Now, in the accent: a dot at the hours' edge and a line across the days. */
@Composable
private fun NowLine(
    y: Dp,
    gutter: Dp,
    colour: Color,
) {
    Box(
        modifier =
            Modifier
                .fillMaxWidth()
                .offset(y = y - 1.dp)
                .height(2.dp)
                .padding(start = gutter)
                .background(colour),
    )
    Box(modifier = Modifier.offset(x = gutter - 5.dp, y = y - 5.dp).size(10.dp).background(colour, CircleShape))
}
