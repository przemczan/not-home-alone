package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_date_and_time
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/*
 * The parts Settings › Backups and Settings › Updates (designs 15.1–15.7) draw their cards with, as the web's
 * Settings pages: a card with an icon and a title, terms and values in two columns, and parts under a line.
 */

/** A card of the page: its [icon] and [title] at the top, then [content] with 12 dp between its parts. */
@Composable
internal fun ServerSettingsCard(
    icon: DrawableResource,
    title: String,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier =
                Modifier.fillMaxWidth().padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space3Point5,
                    bottom = NhaSpacing.space1Point5,
                ),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.mutedForeground)
            Text(
                text = title,
                style = NhaTheme.typography.cardTitle,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
        }
        Column(
            modifier =
                Modifier.fillMaxWidth().padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    bottom = NhaSpacing.space3Point5,
                ),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            content = content,
        )
    }
}

/** A part of a card under a line, such as the kept snapshots. */
@Composable
internal fun SettingsSubSection(content: @Composable ColumnScope.() -> Unit) {
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.borderSubtle))
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            content = content,
        )
    }
}

/** A term of a [DescriptionList] and its value. */
internal class Description(
    val term: String,
    val value: @Composable () -> Unit,
)

/**
 * Terms and their values in two columns, as the web's DescriptionList: the terms as wide as the widest, at
 * most half the card, and each value beside its term, taking the rest.
 */
@Composable
internal fun DescriptionList(items: List<Description>) {
    val columnGap = NhaSpacing.space4
    val rowGap = NhaSpacing.space2
    Layout(
        modifier = Modifier.fillMaxWidth(),
        content = {
            items.forEach { item ->
                Text(text = item.term, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
                Box { item.value() }
            }
        },
    ) { measurables, constraints ->
        val terms = measurables.filterIndexed { index, _ -> index % 2 == 0 }
        val values = measurables.filterIndexed { index, _ -> index % 2 == 1 }
        val width = constraints.maxWidth
        val termConstraints = Constraints(maxWidth = width / 2)
        val termPlaceables = terms.map { it.measure(termConstraints) }
        val termWidth = termPlaceables.maxOfOrNull { it.width } ?: 0
        val gap = columnGap.roundToPx()
        val valuePlaceables = values.map { it.measure(Constraints(maxWidth = (width - termWidth - gap).coerceAtLeast(0))) }
        val rowHeights = termPlaceables.indices.map { maxOf(termPlaceables[it].height, valuePlaceables[it].height) }
        val between = rowGap.roundToPx()
        val height = rowHeights.sum() + between * (rowHeights.size - 1).coerceAtLeast(0)
        layout(width, height) {
            var y = 0
            rowHeights.forEachIndexed { index, rowHeight ->
                termPlaceables[index].placeRelative(0, y)
                valuePlaceables[index].placeRelative(termWidth + gap, y)
                y += rowHeight + between
            }
        }
    }
}

@Composable
internal fun ValueText(text: String) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.foreground)
}

@Composable
internal fun MutedText(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground, modifier = modifier)
}

/** A moment as "18 December 2026, 03:00", as the web's long date and short time. */
@Composable
internal fun moment(
    instant: Instant,
    timeZone: TimeZone,
): String =
    stringResource(
        Res.string.accounts_settings_mobile_date_and_time,
        longDate(instant.toLocalDateTime(timeZone).date),
        clockTime(instant, timeZone),
    )

/** A day as "17 December 2026", as the web's long date. */
@Composable
internal fun longDate(date: LocalDate): String =
    stringResource(Res.string.mobile_newer_app_date, date.day.toString(), stringResource(monthName(date.month)), date.year.toString())
