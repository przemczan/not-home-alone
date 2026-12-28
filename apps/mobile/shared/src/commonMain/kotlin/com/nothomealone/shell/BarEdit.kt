package com.nothomealone.shell

import com.nothomealone.modules.ModuleEntry

/**
 * A member's bar while they edit it (docs/mobile-app/decisions/0042): where each module is now, and what Done saves.
 * Every move is a [swap], so the bar is never short. [editBar] starts one.
 */
class BarEdit private constructor(
    /** The picks when editing started, which [hasChanges] compares with; null for a member who never chose. */
    private val saved: List<String>?,
    /** The picks the bar was last laid out from: a place that still shows what they gave it keeps its pick. */
    private val base: List<String>?,
    private val open: List<ModuleEntry>,
    private val places: List<ModuleEntry?>,
    /** The tiles of More. One that left the bar has the place of the one it was swapped with. */
    val more: List<ModuleEntry>,
) {
    /** The modules in the bar, in its order. */
    val bar: List<ModuleEntry> = places.filterNotNull()

    private val picksByPlace: List<String?>? = resolvePicks()

    /** What Done saves: the picked modules' keys, or null to have the default bar. */
    val picks: List<String>? = picksByPlace?.filterNotNull()

    val hasChanges: Boolean get() = picks != saved

    /** Whether a tap or a drop of one on the other swaps them: two tiles in More have no order of their own. */
    fun canSwap(
        one: String,
        other: String,
    ): Boolean = one != other && isShown(one) && isShown(other) && (isInBar(one) || isInBar(other))

    /** Puts each of the two modules in the other's place; nothing changes for two that can't swap. */
    fun swap(
        one: String,
        other: String,
    ): BarEdit {
        if (!canSwap(one, other)) return this
        val modules = (bar + more).associateBy { it.key }

        fun swapped(module: ModuleEntry): ModuleEntry =
            when (module.key) {
                one -> modules.getValue(other)
                other -> modules.getValue(one)
                else -> module
            }
        return BarEdit(saved, base, open, places.map { it?.let(::swapped) }, more.map(::swapped))
    }

    /** The key of the picked module that is away and gets the place of [module] back when it returns, or null. */
    fun keptFor(module: String): String? {
        val place = places.indexOfFirst { it?.key == module }
        return picksByPlace?.getOrNull(place)?.takeIf { it != module }
    }

    /** Lays out the default bar; Done then clears the picks. */
    fun useDefault(): BarEdit = laidOut(saved, base = null, open)

    /** The same edit once other modules are [open]: one that went away leaves it, and the member's changes stay. */
    fun withOpen(open: List<ModuleEntry>): BarEdit =
        if (open.map { it.key }.toSet() == this.open.map { it.key }.toSet()) this else laidOut(saved, base = picks, open)

    private fun isInBar(module: String): Boolean = bar.any { it.key == module }

    private fun isShown(module: String): Boolean = isInBar(module) || more.any { it.key == module }

    private fun resolvePicks(): List<String?>? {
        val before = barPlaces(open, base)
        if (places == before) return base
        // A member who never chose picks the bar as they leave it.
        if (base == null) return places.map { it?.key }
        val picks =
            places
                .mapIndexed { place, module -> if (module == before[place]) base.getOrNull(place) else module?.key }
                .toMutableList()
        // The list has no gaps on the server, so a place without a pick before a picked one is saved as it shows.
        for (place in 0..picks.indexOfLast { it != null }) picks[place] = picks[place] ?: places[place]?.key
        // Keeping a pick that is away can bring another stand-in to its place: that place is saved as it shows too.
        while (true) {
            val shown = barPlaces(open, picks.filterNotNull())
            val moved = places.indices.firstOrNull { places[it] != null && shown[it] != places[it] } ?: return picks
            picks[moved] = places[moved]?.key
        }
    }

    internal companion object {
        fun laidOut(
            saved: List<String>?,
            base: List<String>?,
            open: List<ModuleEntry>,
        ): BarEdit {
            val tabs = shellTabs(open, base)
            return BarEdit(saved, base, open, barPlaces(open, base), tabs.more)
        }
    }
}

/** Starts editing the bar of a member who [picked] these modules, with those [open] to them now. */
fun editBar(
    open: List<ModuleEntry>,
    picked: List<String>?,
): BarEdit = BarEdit.laidOut(saved = picked, base = picked, open = open)

/** Whether there is an order to change: with one module or none, More has no "Edit bar". */
val ShellTabs.canEditBar: Boolean get() = bar.size > 1
