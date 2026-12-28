package com.nothomealone.shell

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.ui.components.SwapDragState
import com.nothomealone.ui.components.SwapLook
import kotlinx.coroutines.CancellationException

/** What the member's last move did, which the editor shows and says. */
sealed interface BarChange {
    /** [moved] and [other] traded places. */
    data class Swapped(
        /** Grows with every swap, so the same two swapped again are another change. */
        val number: Int,
        val moved: String,
        val other: String,
        /** Done by taps or a screen reader, whose focus goes with [moved]; a drag has none. */
        val keepsFocus: Boolean,
    ) : BarChange

    data object ToDefault : BarChange
}

/** How Done ended. */
enum class BarSave { Saved, Unneeded, Failed }

/**
 * The edit mode of the bar, from "Edit bar" to Done (docs/mobile-app/decisions/0042): the [edit] so far, what is
 * [picked] by a tap, and the save under way. The moves themselves are [BarEdit]'s.
 */
@Stable
class BarEditor(
    private val save: suspend (picks: List<String>?) -> Unit,
) {
    /** The bar as edited so far, or null outside the edit mode. */
    var edit: BarEdit? by mutableStateOf(null)
        private set

    /** The module tapped first, which the next tap swaps. */
    var picked: String? by mutableStateOf(null)
        private set

    var saving: Boolean by mutableStateOf(false)
        private set

    var lastChange: BarChange? by mutableStateOf(null)
        private set

    /** Shared by More and the editor, so a tile held in the one is dragged on in the other. */
    val drag = SwapDragState()

    private var swaps = 0

    fun start(
        open: List<ModuleEntry>,
        picks: List<String>?,
    ) {
        close()
        edit = editBar(open, picks)
    }

    /** Picks the module, lets go of it when it was picked, or swaps it with the one that was; answers whether it swapped. */
    fun tap(module: String): Boolean {
        val first = picked
        if (first != null && first != module) return swap(first, module, keepsFocus = true)
        if (saving) return false
        picked = if (first == null) module else null
        lastChange = null
        return false
    }

    fun letGo() {
        picked = null
    }

    /** Puts [moved] and [other] in each other's place, and answers whether they could be. */
    fun swap(
        moved: String,
        other: String,
        keepsFocus: Boolean,
    ): Boolean {
        val before = edit?.takeIf { !saving && it.canSwap(moved, other) } ?: return false
        edit = before.swap(moved, other)
        picked = null
        lastChange = BarChange.Swapped(++swaps, moved, other, keepsFocus)
        return true
    }

    fun useDefault() {
        if (saving) return
        edit = edit?.useDefault()
        picked = null
        lastChange = BarChange.ToDefault
    }

    /** Goes on with the modules [open] now; the mode ends when there is no order left to change. */
    fun follow(open: List<ModuleEntry>) {
        val before = edit ?: return
        val now = before.withOpen(open)
        if (now === before) return
        if (now.bar.size < 2) return close()
        edit = now
        lastChange = null
        if (open.none { it.key == picked }) picked = null
    }

    fun close() {
        edit = null
        picked = null
        lastChange = null
    }

    /** Saves the edit, if anything changed, and ends the mode; one that couldn't be saved stays. Null while a save is under way. */
    suspend fun done(): BarSave? {
        val edited = edit?.takeIf { !saving } ?: return null
        if (!edited.hasChanges) return BarSave.Unneeded.also { close() }
        picked = null
        saving = true
        try {
            save(edited.picks)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return BarSave.Failed
        } finally {
            saving = false
        }
        close()
        return BarSave.Saved
    }
}

/** How [module]'s tile looks now, by what is lifted, or else picked, and what that can swap with. */
internal fun BarEdit.lookOf(
    module: String,
    picked: String?,
    lifted: String?,
    over: String?,
): SwapLook {
    val active = lifted ?: picked
    return when {
        module == lifted -> if (over == null) SwapLook.Left else SwapLook.LeftForOther
        module == over -> SwapLook.Under
        module == active -> SwapLook.Picked
        active != null -> if (canSwap(active, module)) SwapLook.CanSwap else SwapLook.CannotSwap
        keptFor(module) != null -> SwapLook.Kept
        else -> SwapLook.CanMove
    }
}
