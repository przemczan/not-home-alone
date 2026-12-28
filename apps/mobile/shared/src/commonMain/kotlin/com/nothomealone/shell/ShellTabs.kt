package com.nothomealone.shell

import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys

/**
 * Where the modules open to the member sit (docs/mobile-app/decisions/0042): [bar] holds those with a tab
 * between Today and More, [more] the tiles of More's panel, which shows while [hasMore].
 */
data class ShellTabs(
    val bar: List<ModuleEntry>,
    val more: List<ModuleEntry>,
    val hasSettings: Boolean = false,
) {
    /** More shows whenever it has something: a module that isn't in the bar, or Settings. */
    val hasMore: Boolean get() = more.isNotEmpty() || hasSettings
}

/**
 * Lays out the [open] modules by what the member [picked], module keys in the bar's order, or null for a member who
 * never chose. A picked module that is open has its place; a place whose module is away, or that has none, goes to the
 * first open module in the app's order that isn't picked, and isn't drawn when none is left. The others are in More, in
 * the app's order.
 */
fun shellTabs(
    open: List<ModuleEntry>,
    picked: List<String>? = null,
    hasSettings: Boolean = false,
): ShellTabs {
    val inAppOrder = open.sortedBy { it.tab.order }
    val picks = (picked ?: DEFAULT_PICKS).distinct().take(BAR_PLACES)
    val pickedModules = inAppOrder.filter { it.key in picks }.associateBy { it.key }
    val standIns = ArrayDeque(inAppOrder.filterNot { it.key in picks })
    val bar = List(BAR_PLACES) { place -> pickedModules[picks.getOrNull(place)] ?: standIns.removeFirstOrNull() }.filterNotNull()
    // Every open picked module has its place, so what is left of the stand-ins is what the bar doesn't hold.
    return ShellTabs(bar = bar, more = standIns.toList(), hasSettings = hasSettings)
}

/** The places between Today and More. */
private const val BAR_PLACES = 3

/** What a member who never chose counts as having picked. */
private val DEFAULT_PICKS = listOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR, ModuleKeys.CHAT)
