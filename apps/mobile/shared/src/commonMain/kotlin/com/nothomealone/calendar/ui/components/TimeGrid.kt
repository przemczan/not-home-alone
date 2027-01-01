package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import com.composeunstyled.Text
import com.nothomealone.calendar.view.DayBlock
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.dayBlocksOn
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_all_day
import com.nothomealone.resources.calendar_screens_all_day_on
import com.nothomealone.resources.calendar_screens_more
import com.nothomealone.resources.calendar_screens_more_on
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_rss
import com.nothomealone.text.dayHeading
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.FirstLineMark
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OutsideChip
import com.nothomealone.ui.components.OutsideNameIcon
import com.nothomealone.ui.components.atAnyFontScale
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.line
import com.nothomealone.ui.components.outsideOutline
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import com.nothomealone.ui.theme.tappable
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Room above midnight, so its label isn't cut. */
private val GRID_TOP = NhaSpacing.space3

/** Room for an hour's item to hold two lines: on the Day its title and people, on the Week its title over a face. */
private val HOUR_HEIGHT = NhaSpacing.space16 - NhaSpacing.space1

private const val HOURS_IN_DAY = 24
private const val MINUTES_IN_HOUR = 60
private val MIN_BLOCK_HEIGHT = 20.dp
private val BAR = 3.dp

/** How many all-day items the Day names before the rest go behind "3 more". */
private const val ALL_DAY_NAMED = 2

/** Blocks side by side in a day's column: titles fit in thirds of the screen, initials in halves of a week's day. */
private const val DAY_COLUMNS = 3
private const val WEEK_COLUMNS = 2

/** The measures of the Day's hours, which say all about what is on them, and of the Week's, with a short title and faces. */
private class HoursLook(
    val hourHeight: Dp,
    val gutter: Dp,
    val detailed: Boolean,
) {
    fun height(minutes: Int): Dp = hourHeight * minutes / MINUTES_IN_HOUR
}

/** What the hours' items and empty hours do. */
class TimeGridActions(
    val onEvent: (ViewEvent) -> Unit,
    /** "2 more" on a day: those left out. */
    val onMore: (LocalDate, List<ViewEvent>) -> Unit,
    /** An empty hour, with its start; null without edit. */
    val onEmptySlot: ((LocalDateTime) -> Unit)?,
)

/**
 * The Day's and the Week's hours for [days] under their all-day items: scrolled at first to [firstHour], each timed
 * item a block side by side with those it overlaps, and on [today] a line at [now]. One day names its items
 * and their people; a week's columns are narrow, so its blocks carry a short title over the faces of who takes part. Where
 * more overlap than fit, the last block says how many more there are.
 */
@Composable
fun TimeGrid(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    members: Map<String, Member>,
    today: LocalDate,
    now: LocalDateTime,
    firstHour: Int,
    actions: TimeGridActions,
    contentPadding: PaddingValues,
    modifier: Modifier = Modifier,
) {
    val detailed = days.size == 1
    // The Day's hours grow with the text, so an hour always holds an item's two lines. The Week's text keeps its size.
    val dayHour = HOUR_HEIGHT * LocalDensity.current.fontScale.coerceAtLeast(1f)
    val look =
        HoursLook(
            hourHeight = if (detailed) dayHour else HOUR_HEIGHT,
            gutter = rememberHourGutter(detailed),
            detailed = detailed,
        )
    Column(modifier = modifier.fillMaxSize()) {
        if (detailed) AllDayChips(days.single(), events, actions) else AllDayIcons(days, events, look.gutter, actions)
        val firstPx = with(LocalDensity.current) { (look.hourHeight * firstHour.coerceIn(0, HOURS_IN_DAY - 1)).roundToPx() }
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState(firstPx))
                    .padding(contentPadding),
        ) {
            Hours(days, events, members, now.takeIf { it.date == today }, look, actions)
        }
    }
}

/** The room left of a week's days, which its dates over the hours keep too. */
@Composable
internal fun weekGutter(): Dp = rememberHourGutter(detailed = false)

private fun hourLabel(
    hour: Int,
    detailed: Boolean,
): String = clockText(LocalTime(hour, 0)).let { if (detailed) it else it.substringBefore(':') }

/**
 * The hours' column on the left: as wide as an hour's label at the user's text size, with room either side, so a
 * large text size never wraps its last digit. Every label is as wide, as its digits are.
 */
@Composable
private fun rememberHourGutter(detailed: Boolean): Dp {
    val measurer = rememberTextMeasurer()
    val style = hourLabelStyle()
    val density = LocalDensity.current
    return remember(measurer, style, density, detailed) {
        val label = measurer.measure(hourLabel(0, detailed), style, softWrap = false, maxLines = 1)
        with(density) { label.size.width.toDp() } + NhaSpacing.space3 + NhaSpacing.space2
    }
}

@Composable
private fun hourLabelStyle(): TextStyle = NhaTheme.typography.bodySm.copy(fontFeatureSettings = "tnum")

/** The day's all-day items over its hours, as chips that open them; past [ALL_DAY_NAMED] the rest wait behind one. */
@Composable
private fun AllDayChips(
    day: LocalDate,
    events: List<ViewEvent>,
    actions: TimeGridActions,
) {
    val allDay = eventsOn(events.filter { it.allDay }, day)
    if (allDay.isEmpty()) return
    val named = if (allDay.size > ALL_DAY_NAMED + 1) allDay.take(ALL_DAY_NAMED) else allDay
    val rest = allDay.drop(named.size)
    ChipRow(modifier = Modifier.padding(bottom = NhaSpacing.space2)) {
        named.forEach { event ->
            val outside = event.outside
            val label = viewEventLabel(event)
            val chip = Modifier.testTag("calendar-event-${event.key}")
            if (outside != null) {
                OutsideChip(
                    text = viewEventTitle(event),
                    colour = eventColour(outside.colour).color,
                    onClick = { actions.onEvent(event) },
                    modifier = chip.semantics { contentDescription = label },
                )
            } else {
                AddMoreChip(
                    text = viewEventTitle(event),
                    icon = allDayIcon(event),
                    onClick = { actions.onEvent(event) },
                    modifier = chip,
                )
            }
        }
        if (rest.isNotEmpty()) {
            AddMoreChip(
                text = pluralStringResource(Res.plurals.calendar_screens_more, rest.size, rest.size),
                icon = Res.drawable.ic_calendar,
                onClick = { actions.onMore(day, rest) },
            )
        }
    }
}

private fun allDayIcon(event: ViewEvent): DrawableResource =
    when {
        event.outside != null -> Res.drawable.ic_rss
        event.birthday -> Res.drawable.ic_cake
        else -> Res.drawable.ic_calendar
    }

/** Each day's all-day item over the week's hours, as its icon in its member's or outside calendar's colour; with several, how many. */
@Composable
private fun AllDayIcons(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    gutter: Dp,
    actions: TimeGridActions,
) {
    val byDay = days.map { day -> day to eventsOn(events.filter { it.allDay }, day) }
    if (byDay.all { it.second.isEmpty() }) return
    Row(modifier = Modifier.fillMaxWidth().padding(start = gutter, end = NhaSpacing.space3)) {
        byDay.forEach { (day, allDay) ->
            Box(modifier = Modifier.weight(1f)) {
                val single = allDay.singleOrNull()
                when {
                    single != null -> {
                        val outside = single.outside
                        val colour = eventColour(if (outside != null) outside.colour else single.colour)
                        AllDayCell(
                            label = "${viewEventLabel(single)}, ${stringResource(Res.string.calendar_all_day)}",
                            look =
                                if (outside != null) {
                                    Modifier.outsideOutline(colour.color, NhaRadius.lg)
                                } else {
                                    Modifier.background(colour.subtle, RoundedCornerShape(NhaRadius.lg))
                                },
                            onClick = { actions.onEvent(single) },
                            modifier = Modifier.testTag("calendar-event-${single.key}"),
                        ) {
                            Icon(allDayIcon(single), contentDescription = null, size = NhaSpacing.space4Point5, tint = colour.foreground)
                        }
                    }

                    allDay.isNotEmpty() -> {
                        AllDayCell(
                            label =
                                pluralStringResource(
                                    Res.plurals.calendar_screens_all_day_on,
                                    allDay.size,
                                    allDay.size,
                                    dayHeading(day),
                                ),
                            look = Modifier.background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg)),
                            onClick = { actions.onMore(day, allDay) },
                        ) {
                            Text(text = allDay.size.toString(), style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
                        }
                    }
                }
            }
        }
    }
}

/** A tile as wide as its day, drawn by its [look], in a touch area 48 dp high. */
@Composable
private fun AllDayCell(
    label: String,
    look: Modifier,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .height(NhaSpacing.controlLg)
                .tappable(onClick)
                .semantics { contentDescription = label }
                .padding(horizontal = NhaSpacing.space0Point5, vertical = NhaSpacing.space2)
                .then(look),
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** The day's 24 hours, the items placed on them, the now line, and the empty hours' taps. */
@Composable
private fun Hours(
    days: List<LocalDate>,
    events: List<ViewEvent>,
    members: Map<String, Member>,
    now: LocalDateTime?,
    look: HoursLook,
    actions: TimeGridActions,
) {
    val colors = NhaTheme.colors
    val side = NhaSpacing.space3
    val nowColumn = now?.let { days.indexOf(it.date) }?.takeIf { it >= 0 }
    BoxWithConstraints(
        modifier =
            Modifier
                .fillMaxWidth()
                .height(GRID_TOP + look.hourHeight * HOURS_IN_DAY)
                .testTag("calendar-time-grid")
                .hourLines(look, end = side, line = colors.borderSubtle)
                .emptyHours(days, look, side, actions.onEmptySlot),
    ) {
        val columnWidth = (maxWidth - look.gutter - side) / days.size
        if (nowColumn != null && !look.detailed) {
            Box(
                modifier =
                    Modifier
                        .offset(x = look.gutter + columnWidth * nowColumn, y = GRID_TOP)
                        .size(columnWidth, look.hourHeight * HOURS_IN_DAY)
                        .background(colors.brandSubtle.copy(alpha = colors.brandSubtle.alpha * TODAY_TINT)),
            )
        }
        HourLabels(look)
        days.forEachIndexed { index, day ->
            dayBlocksOn(events, day, maxColumns = if (look.detailed) DAY_COLUMNS else WEEK_COLUMNS).forEach { block ->
                val blockWidth = columnWidth / block.columns
                val height = maxOf(look.height(block.endMinute - block.startMinute) - 2.dp, MIN_BLOCK_HEIGHT)
                val place =
                    Modifier
                        .offset(
                            x = look.gutter + columnWidth * index + blockWidth * block.column + 1.dp,
                            y = GRID_TOP + look.height(block.startMinute) + 1.dp,
                        ).size(blockWidth - 2.dp, height)
                when (block) {
                    is DayBlock.More -> {
                        MoreBlock(block, day, members, look.detailed, onClick = { actions.onMore(day, block.events) }, modifier = place)
                    }

                    is DayBlock.Item -> {
                        val event = block.block.event
                        if (look.detailed) {
                            EventBlock(event, height, members, onClick = { actions.onEvent(event) }, modifier = place)
                        } else {
                            val size = DpSize(blockWidth - 2.dp, height)
                            WeekBlock(block, size, members, onClick = { actions.onEvent(event) }, modifier = place)
                        }
                    }
                }
            }
        }
        if (now != null && nowColumn != null) {
            NowLine(
                x = look.gutter + columnWidth * nowColumn,
                y = GRID_TOP + look.height(now.hour * MINUTES_IN_HOUR + now.minute),
                width = columnWidth,
                colour = colors.indicator,
            )
        }
    }
}

private const val TODAY_TINT = 0.6f

/** A tap on an hour with nothing on it calls [onEmptySlot] with its start. */
private fun Modifier.emptyHours(
    days: List<LocalDate>,
    look: HoursLook,
    end: Dp,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
): Modifier =
    if (onEmptySlot == null) {
        this
    } else {
        pointerInput(days, look.gutter, onEmptySlot) {
            detectTapGestures { tap ->
                // The hours' labels are no day's.
                if (tap.x < look.gutter.toPx()) return@detectTapGestures
                val hour = ((tap.y - GRID_TOP.toPx()) / look.hourHeight.toPx()).toInt().coerceIn(0, HOURS_IN_DAY - 1)
                val column = ((tap.x - look.gutter.toPx()) / ((size.width - look.gutter.toPx() - end.toPx()) / days.size)).toInt()
                days.getOrNull(column)?.let { day -> onEmptySlot(LocalDateTime(day, LocalTime(hour, 0))) }
            }
        }
    }

/** A hairline across at each hour, right of its label. */
private fun Modifier.hourLines(
    look: HoursLook,
    end: Dp,
    line: Color,
): Modifier =
    drawBehind {
        for (hour in 0 until HOURS_IN_DAY) {
            val y = (GRID_TOP + look.hourHeight * hour).toPx()
            drawLine(line, Offset(look.gutter.toPx(), y), Offset(size.width - end.toPx(), y), NhaBorderWidth.borderWidth.toPx())
        }
    }

@Composable
private fun HourLabels(look: HoursLook) {
    for (hour in 0 until HOURS_IN_DAY) {
        Text(
            text = hourLabel(hour, look.detailed),
            style = hourLabelStyle(),
            color = NhaTheme.colors.subtleForeground,
            softWrap = false,
            maxLines = 1,
            modifier =
                Modifier
                    .offset(y = GRID_TOP + look.hourHeight * hour - NhaSpacing.space2Point5)
                    .width(look.gutter)
                    .padding(start = NhaSpacing.space3),
        )
    }
}

/**
 * An item on the Day's hours in its first participant's colour: its title, then its people and place. An outside event
 * is outlined in its calendar's, whose name stands in place of the people. One too short for room above its title has
 * one line of it alone, in the middle, so the title isn't cut.
 */
@Composable
private fun EventBlock(
    event: ViewEvent,
    height: Dp,
    members: Map<String, Member>,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val outside = event.outside
    val colour = eventColour(if (outside != null) outside.colour else event.colour)
    val times = viewEventTimes(event)
    val style = NhaTheme.typography.bodySm
    val short = height < style.lineHeight() + NhaSpacing.space1
    Column(
        verticalArrangement = if (short) Arrangement.Center else Arrangement.Top,
        modifier =
            modifier
                .then(
                    if (outside != null) {
                        Modifier.outsideOutline(colour.color, NhaRadius.lg)
                    } else {
                        Modifier.eventTint(colour, bar = BAR, radius = NhaRadius.lg)
                    },
                ).tappable(onClick)
                .semantics(mergeDescendants = true) { stateDescription = times }
                .testTag("calendar-event-${event.key}")
                .padding(start = BAR + NhaSpacing.space2, end = NhaSpacing.space1, top = if (short) 0.dp else NhaSpacing.space1),
    ) {
        if (outside != null) {
            BlockWords(
                title = viewEventTitle(event),
                supporting = peopleAndPlace(event, members),
                colour = NhaTheme.colors.foreground,
                titleLines = if (short) 1 else TITLE_LINES,
                supportingLead = { OutsideNameIcon(colour) },
            )
        } else {
            BlockWords(viewEventTitle(event), peopleAndPlace(event, members), colour.foreground, titleLines = if (short) 1 else TITLE_LINES)
        }
    }
}

/** The most lines a title takes on the Day's hours. */
private const val TITLE_LINES = 2

@Composable
private fun BlockWords(
    title: String,
    supporting: String,
    colour: Color,
    titleLines: Int = TITLE_LINES,
    supportingLead: (@Composable () -> Unit)? = null,
) {
    Text(
        text = title,
        style = NhaTheme.typography.bodySm.copy(fontWeight = FontWeight.SemiBold),
        color = colour,
        maxLines = titleLines,
        overflow = TextOverflow.Ellipsis,
    )
    if (supporting.isNotEmpty()) {
        val style = NhaTheme.typography.bodySm
        Row(
            modifier = Modifier.onlyWithRoomFor(style.lineHeight()),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        ) {
            if (supportingLead != null) FirstLineMark(style, supportingLead)
            Text(text = supporting, style = style, color = colour, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Leaves the line or face out where not even its first [height] fits, rather than cutting it in half. */
private fun Modifier.onlyWithRoomFor(height: Dp): Modifier =
    layout { measurable, constraints ->
        if (constraints.maxHeight < height.roundToPx()) {
            layout(0, 0) {}
        } else {
            val content = measurable.measure(constraints)
            layout(content.width, content.height) { content.place(0, 0) }
        }
    }

/**
 * An item on the Week's hours: its title, then the faces of who takes part, as many as fit under it. One too short for
 * both has its title alone. Half a day wide it has no room for words, so it shows their initials instead. An outside
 * event is outlined, with the outside icon in place of the faces.
 */
@Composable
private fun WeekBlock(
    block: DayBlock.Item,
    size: DpSize,
    members: Map<String, Member>,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val event = block.block.event
    val outside = event.outside
    val colour = eventColour(if (outside != null) outside.colour else event.colour)
    val label = "${viewEventLabel(event)}, ${viewEventTimes(event)}"
    val people = event.participantIds.mapNotNull(members::get)
    val titled = size.width >= WEEK_TITLE_MIN_WIDTH
    Column(
        modifier =
            modifier
                .then(
                    if (outside != null) {
                        Modifier.outsideOutline(colour.color, NhaRadius.lg)
                    } else {
                        Modifier.eventTint(colour, bar = BAR, radius = NhaRadius.lg, onTop = true)
                    },
                ).tappable(onClick)
                .clearAndSetSemantics {
                    contentDescription = label
                    role = Role.Button
                    onClick {
                        onClick()
                        true
                    }
                }.testTag("calendar-event-${event.key}")
                .padding(top = WEEK_BLOCK_TOP),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(if (titled) WEEK_FACE_GAP else NhaSpacing.space0),
    ) {
        if (titled) {
            val faceHeight =
                when {
                    outside != null -> OUTSIDE_ICON
                    people.isEmpty() -> 0.dp
                    else -> AvatarSize.Xs.diameter
                }
            WeekTitle(
                title = viewEventTitle(event),
                colour = if (outside != null) NhaTheme.colors.foreground else colour.foreground,
                room = size.height - WEEK_BLOCK_TOP,
                faceRoom = faceHeight + WEEK_FACE_GAP,
            )
        }
        when {
            outside != null -> BlockIcon(Res.drawable.ic_rss, colour.foreground)
            people.isEmpty() && !titled -> BlockIcon(Res.drawable.ic_calendar, colour.foreground)
        }
        people.forEach { member ->
            if (titled) {
                Box(modifier = Modifier.onlyWithRoomFor(AvatarSize.Xs.diameter)) {
                    Avatar(member.displayName, memberColor(member.colour), size = AvatarSize.Xs, photoUrl = member.avatarUrl)
                }
            } else {
                val style = narrowBlockStyle()
                Text(
                    text = member.displayName.take(1),
                    style = style,
                    color = colour.foreground,
                    maxLines = 1,
                    modifier = Modifier.onlyWithRoomFor(style.lineHeight()),
                )
            }
        }
    }
}

/** A Week's block's [title], on as many lines as leave [faceRoom] of its [room], or on all of it where not even one does. */
@Composable
private fun WeekTitle(
    title: String,
    colour: Color,
    room: Dp,
    faceRoom: Dp,
) {
    val style = weekTitleStyle()
    val line = style.lineHeight()
    val beforeFaces = room - faceRoom
    Text(
        text = title,
        style = style,
        color = colour,
        textAlign = TextAlign.Center,
        maxLines = ((if (beforeFaces >= line) beforeFaces else room) / line).toInt().coerceIn(1, WEEK_TITLE_LINES),
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.padding(horizontal = NhaSpacing.spacePx),
    )
}

@Composable
private fun BlockIcon(
    icon: DrawableResource,
    tint: Color,
) = Icon(icon, contentDescription = null, size = OUTSIDE_ICON, tint = tint, modifier = Modifier.onlyWithRoomFor(OUTSIDE_ICON))

/** The narrowest block of the Week with a title, which holds about six letters. Half a day on a phone is narrower. */
private val WEEK_TITLE_MIN_WIDTH = NhaSpacing.space8 + NhaSpacing.space1

/** The most lines a title takes on the Week's hours. */
private const val WEEK_TITLE_LINES = 3

private val WEEK_BLOCK_TOP = NhaSpacing.space1
private val WEEK_FACE_GAP = NhaSpacing.space0Point5
private val OUTSIDE_ICON = NhaSpacing.space4

/** A title on the Week's hours: about 11 sp at any text size, as a day there is never wider. */
@Composable
private fun weekTitleStyle(): TextStyle =
    narrowBlockStyle().let { it.copy(fontSize = it.fontSize * WEEK_TITLE_SCALE, lineHeight = WEEK_TITLE_LINE, hyphens = Hyphens.Auto) }

private const val WEEK_TITLE_SCALE = 0.8f
private val WEEK_TITLE_LINE = 1.2.em

@Composable
private fun TextStyle.lineHeight(): Dp = with(LocalDensity.current) { line.toDp() }

/** A letter or a count in a block of the Week too narrow for a larger text size, which keeps its size as an avatar's initials do. */
@Composable
private fun narrowBlockStyle(): TextStyle = NhaTheme.typography.label.let { it.copy(fontSize = it.fontSize.atAnyFontScale()) }

/** Those that don't fit side by side: "2 more" and whose they are, or from which calendars, on the Day, "+2" on the Week. */
@Composable
private fun MoreBlock(
    block: DayBlock.More,
    day: LocalDate,
    members: Map<String, Member>,
    detailed: Boolean,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val count = block.events.size
    val label = pluralStringResource(Res.plurals.calendar_screens_more_on, count, count, dayHeading(day))
    Column(
        modifier =
            modifier
                .clip(RoundedCornerShape(NhaRadius.lg))
                .background(DesignLook.fill)
                .tappable(onClick)
                .semantics { contentDescription = label }
                .testTag("calendar-more-$day-${block.startMinute}")
                .padding(horizontal = if (detailed) NhaSpacing.space2 else NhaSpacing.space0, vertical = NhaSpacing.space1),
        horizontalAlignment = if (detailed) Alignment.Start else Alignment.CenterHorizontally,
        verticalArrangement = if (detailed) Arrangement.Top else Arrangement.Center,
    ) {
        if (detailed) {
            val people =
                block.events
                    .flatMap { it.participantIds }
                    .distinct()
                    .mapNotNull { members[it]?.displayName?.let(::greetingName) }
            val calendars = block.events.mapNotNull { it.outside?.name }.distinct()
            BlockWords(
                title = pluralStringResource(Res.plurals.calendar_screens_more, count, count),
                supporting = (people + calendars).joinToString(", "),
                colour = NhaTheme.colors.foreground,
            )
        } else {
            Text(text = "+$count", style = narrowBlockStyle(), color = NhaTheme.colors.foreground, maxLines = 1, softWrap = false)
        }
    }
}

/** Now: a dot at the day's edge and a line across it. */
@Composable
private fun NowLine(
    x: Dp,
    y: Dp,
    width: Dp,
    colour: Color,
) {
    Box(modifier = Modifier.offset(x = x, y = y - 1.dp).size(width, 2.dp).background(colour))
    Box(
        modifier =
            Modifier
                .offset(
                    x = x - NhaSpacing.space1,
                    y = y - NhaSpacing.space1,
                ).size(NhaSpacing.space2)
                .background(colour, CircleShape),
    )
}
