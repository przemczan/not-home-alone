package com.nothomealone.shell

import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.TabPlace

/**
 * Where the enabled modules sit (docs/mobile-app/decisions/0013): [bar] holds the modules with a tab of
 * their own after Today, [more] the rows of the More sheet, which shows while [hasMore]. Every one of them has
 * a [ModuleEntry.tab].
 */
data class ShellTabs(
    val bar: List<ModuleEntry>,
    val more: List<ModuleEntry>,
) {
    val hasMore: Boolean get() = more.isNotEmpty()
}

/**
 * Lays out the [enabled] modules: Today and the bar's modules as tabs and the others in More; with four or
 * fewer destinations, Today among them, every one is a tab and More goes (design-system 0008). A module with no
 * tab, reached from another module's screens, is neither, and isn't counted.
 */
fun shellTabs(enabled: List<ModuleEntry>): ShellTabs {
    val placed = enabled.mapNotNull { module -> module.tab?.let { module to it } }
    val ordered = placed.sortedWith(compareBy({ it.second.place }, { it.second.order })).map { it.first }
    if (ordered.size + 1 <= MAX_DESTINATIONS_WITHOUT_MORE) return ShellTabs(bar = ordered, more = emptyList())
    val (barPlaced, morePlaced) = ordered.partition { it.tab?.place == TabPlace.Bar }
    // Today and More take two of the bar's five places.
    val bar = barPlaced.take(MAX_MODULE_TABS_WITH_MORE)
    return ShellTabs(bar = bar, more = barPlaced.drop(bar.size) + morePlaced)
}

private const val MAX_DESTINATIONS_WITHOUT_MORE = 4
private const val MAX_MODULE_TABS_WITH_MORE = 3
