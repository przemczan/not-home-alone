package com.nothomealone.ui.components

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.ui.theme.NhaTheme

/** Some of a list's [rows] under a [title], or under none when they are all there is. */
internal class RowsSection<T>(
    val key: String,
    val title: String?,
    val rows: List<T>,
    /** How many the title says there are, always; null says how many rows there are once the list is long. */
    val count: Int? = null,
    /** Given for a section whose title folds it away and back. */
    val folding: SectionFolding? = null,
    /** False for one whose rows all wait for the member, such as what expires soon: it shows them however many. */
    val foldsLong: Boolean = true,
    /** What the row for those folded away says, given how many; null names the section. */
    val moreText: (@Composable (hidden: Int) -> String)? = null,
    /** What the title does to all its rows at once, such as "Clear". */
    val action: SectionAction? = null,
) {
    val open: Boolean get() = folding?.open != false
}

internal class SectionAction(
    val text: String,
    val onClick: () -> Unit,
)

internal class SectionFolding(
    val open: Boolean,
    val onOpenChange: (Boolean) -> Unit,
)

/** Where a [SectionedList] should scroll to next. */
@Stable
internal class SectionJump {
    var to: String? by mutableStateOf(null)
}

/**
 * A screen's list in [sections], the empty ones left out, after the row [before] them all: a long section
 * folds, unless not [RowsSection.foldsLong], and once there are many rows each title says how many it holds
 * (docs/mobile-app/ui-guidelines.md, section 6). A [jump] scrolls to a section's title. A list with [paging] loads on
 * as its end nears; it neither folds nor counts, as not all of a section may have loaded.
 */
@Composable
internal fun <T> SectionedList(
    sections: List<RowsSection<T>>,
    keyOf: (T) -> String,
    padding: PaddingValues,
    before: (@Composable () -> Unit)? = null,
    jump: SectionJump = remember { SectionJump() },
    paging: ListPaging? = null,
    modifier: Modifier = Modifier,
    row: @Composable (T) -> Unit,
) {
    var unfolded by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val shown = sections.filter { it.rows.isNotEmpty() }
    val counted = paging == null && shown.sumOf { it.rows.size } > ROWS_WITHOUT_COUNTS
    val state = rememberLazyListState()
    val reducedMotion = NhaTheme.reducedMotion

    fun isWhole(section: RowsSection<T>): Boolean = !section.foldsLong || paging != null || section.key in unfolded
    LaunchedEffect(jump.to) {
        val target = shown.indexOfFirst { it.key == jump.to }
        if (target >= 0) {
            val index = (if (before == null) 0 else 1) + shown.take(target).sumOf { it.itemCount(isWhole(it)) }
            if (reducedMotion) state.scrollToItem(index) else state.animateScrollToItem(index)
        }
        jump.to = null
    }
    val hasBefore = before != null
    LaunchedEffect(hasBefore) {
        // A list at its top keeps its first title in place, so a row arriving over it would stay out of sight.
        if (hasBefore && state.firstVisibleItemIndex <= 1 && state.firstVisibleItemScrollOffset == 0) state.scrollToItem(0)
    }
    paging?.LoadNearEnd(state)
    LazyColumn(state = state, modifier = modifier.fillMaxSize(), contentPadding = padding) {
        if (before != null) item(key = "before") { before() }
        shown.forEach { section ->
            section(
                section = section,
                keyOf = keyOf,
                counted = counted,
                whole = isWhole(section),
                onUnfold = { unfolded = unfolded + section.key },
                row = row,
            )
        }
        if (paging != null) item(key = "load-more") { paging.Foot() }
    }
}

/** The rows this section shows; without a title there is nothing to name what is folded away. */
private fun <T> RowsSection<T>.shownRows(whole: Boolean): List<T> = if (open) rows.sectionRows(whole || title == null) else emptyList()

private fun <T> RowsSection<T>.foldedAway(whole: Boolean): Int = if (open) rows.size - shownRows(whole).size else 0

/** How many of the list's items this section takes: its title, its rows, and the row for those folded away. */
private fun <T> RowsSection<T>.itemCount(whole: Boolean): Int =
    (if (title == null) 0 else 1) + shownRows(whole).size + (if (foldedAway(whole) > 0) 1 else 0)

private fun <T> LazyListScope.section(
    section: RowsSection<T>,
    keyOf: (T) -> String,
    counted: Boolean,
    whole: Boolean,
    onUnfold: () -> Unit,
    row: @Composable (T) -> Unit,
) {
    val title = section.title
    if (title != null) {
        item(key = section.key) {
            SectionTitle(
                title = title,
                count = section.count ?: section.rows.size.takeIf { counted },
                action = section.action?.text,
                onAction = { section.action?.onClick?.invoke() },
                expanded = section.open,
                onExpandedChange = section.folding?.onOpenChange,
            )
        }
    }
    items(section.shownRows(whole), key = { "row-${keyOf(it)}" }) { row(it) }
    val hidden = section.foldedAway(whole)
    if (title != null && hidden > 0) {
        item(key = "${section.key}-more") {
            val moreText = section.moreText
            if (moreText == null) {
                SectionMoreRow(hidden, title, onClick = onUnfold)
            } else {
                SectionMoreRow(hidden, title, onClick = onUnfold, text = moreText(hidden))
            }
        }
    }
}

/** Above this many rows the sections say how many each holds. */
internal const val ROWS_WITHOUT_COUNTS = 20
