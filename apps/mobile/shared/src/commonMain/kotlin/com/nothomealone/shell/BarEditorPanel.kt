package com.nothomealone.shell

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import com.nothomealone.location.phone.joinNames
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.common_nav_more
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.ic_circle_dashed
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_shell_bar_and
import com.nothomealone.resources.mobile_shell_bar_current
import com.nothomealone.resources.mobile_shell_bar_done
import com.nothomealone.resources.mobile_shell_bar_edit
import com.nothomealone.resources.mobile_shell_bar_hint
import com.nothomealone.resources.mobile_shell_bar_in_more
import com.nothomealone.resources.mobile_shell_bar_kept
import com.nothomealone.resources.mobile_shell_bar_kept_place
import com.nothomealone.resources.mobile_shell_bar_now_in_more
import com.nothomealone.resources.mobile_shell_bar_now_in_place
import com.nothomealone.resources.mobile_shell_bar_offline
import com.nothomealone.resources.mobile_shell_bar_only_order
import com.nothomealone.resources.mobile_shell_bar_picked
import com.nothomealone.resources.mobile_shell_bar_place
import com.nothomealone.resources.mobile_shell_bar_stays
import com.nothomealone.resources.mobile_shell_bar_swap_with
import com.nothomealone.resources.mobile_shell_bar_use_default
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SwapFace
import com.nothomealone.ui.components.SwapLift
import com.nothomealone.ui.components.SwapLook
import com.nothomealone.ui.components.SwapPlace
import com.nothomealone.ui.components.SwapTiles
import com.nothomealone.ui.components.dragFeedback
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.swapCell
import com.nothomealone.ui.components.swapStrip
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The [edit] as its panel and its tabs draw it, in values: the panel still shows while it closes, when the [editor] has
 * let go of the edit. [editedBar] makes one.
 */
internal class EditedBar(
    val editor: BarEditor,
    val edit: BarEdit,
    val faces: Map<String, SwapFace>,
    /** The names of the picked modules that are away, by the module in their place. */
    val keptFor: Map<String, String>,
    val places: Map<String, SwapPlace>,
    /** Taps the module's tile or tab. */
    val onTap: (module: String) -> Unit,
)

/** What the [editor] has now, or null outside the edit mode. [registered] names the modules that are away. */
@Composable
internal fun editedBar(
    editor: BarEditor,
    registered: List<ModuleEntry>,
): EditedBar? {
    val edit = editor.edit ?: return null
    val haptics = LocalHapticFeedback.current
    val modules = edit.bar + edit.more
    val faces = modules.associate { it.key to SwapFace(stringResource(it.tab.label), it.tab.icon) }
    val keptFor =
        edit.bar
            .mapNotNull { module ->
                // One that this version of the app doesn't know has no name to show.
                val away = edit.keptFor(module.key)?.let { key -> registered.firstOrNull { it.key == key } }
                away?.let { module.key to stringResource(it.tab.label) }
            }.toMap()
    val swapWith = faces.mapValues { (_, face) -> stringResource(Res.string.mobile_shell_bar_swap_with, face.label) }

    fun swap(
        moved: String,
        other: String,
    ) = editor.swap(moved, other, keepsFocus = true).also { if (it) haptics.dragFeedback() }

    val swapped = editor.lastChange as? BarChange.Swapped
    val places =
        modules.associate { module ->
            val key = module.key
            val look = edit.lookOf(key, editor.picked, editor.drag.lifted, editor.drag.over)
            val where = placeText(edit, faces.getValue(key).label, key, keptFor[key])
            key to
                SwapPlace(
                    look = if (look == SwapLook.Kept && key !in keptFor) SwapLook.CanMove else look,
                    spoken = if (look == SwapLook.CanSwap) stringResource(Res.string.mobile_shell_bar_swap_with, where) else where,
                    actions =
                        modules
                            .filter { !editor.saving && edit.canSwap(key, it.key) }
                            .map { other -> CustomAccessibilityAction(swapWith.getValue(other.key)) { swap(key, other.key) } },
                    face = if (look == SwapLook.LeftForOther) editor.drag.over?.let(faces::get) else null,
                    enabled = !editor.saving,
                    landed = swapped?.takeIf { key == it.moved || key == it.other }?.number,
                    keepsFocus = swapped?.keepsFocus == true && swapped.moved == key,
                )
        }
    return EditedBar(editor, edit, faces, keptFor, places, onTap = { if (editor.tap(it)) haptics.dragFeedback() })
}

/** The bar while it is edited: its modules can be moved between Today and More, which can't. */
@Composable
internal fun editedTabs(bar: EditedBar): List<DockTab> {
    val modules =
        bar.edit.bar.map { module ->
            DockTab(
                label = bar.faces.getValue(module.key).label,
                icon = module.tab.icon,
                selected = false,
                swap = bar.places[module.key],
                modifier = Modifier.swapCell(bar.editor.drag, module.key, inStrip = true),
                onClick = { bar.onTap(module.key) },
            )
        }
    return listOf(lockedTab(Res.string.common_nav_today, Res.drawable.ic_house)) + modules +
        lockedTab(Res.string.common_nav_more, Res.drawable.ic_layout_grid)
}

/**
 * The edit mode of More: the tiles, which are swapped with the tabs under them by dragging or by two taps, the way back
 * to the default bar, and Done. [hasMembers] says whether the member has the tile of Members, which stays.
 */
@Composable
internal fun barEditorPanel(
    bar: EditedBar,
    hasMembers: Boolean,
    online: Boolean,
    onDone: () -> Unit,
): DockPanel {
    val editor = bar.editor
    val edit = bar.edit
    val scroll = rememberScrollState()
    val saving = editor.saving
    val picked = editor.picked
    val change = editor.lastChange
    val title = stringResource(Res.string.mobile_shell_bar_edit)
    val lifted = editor.drag.lifted != null
    return DockPanel(
        key = BAR_EDITOR_PANEL,
        title = title,
        onClose = {
            if (picked != null) {
                editor.letGo()
            } else if (!saving) {
                editor.close()
            }
        },
        row = {
            Box(modifier = Modifier.swapStrip(editor.drag).alpha(if (lifted) UNDER_LIFTED_ALPHA else 1f)) {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_shell_bar_done),
                    onClick = onDone,
                    enabled = online && !saving,
                    busy = saving,
                )
            }
        },
        // A picked tile is let go of first, and a save under way isn't left.
        hasUnsavedChanges = edit.hasChanges && picked == null && !saving,
        standsOnTabs = true,
        swipeCloses = false,
        swap =
            SwapTiles(
                state = editor.drag,
                lift = if (saving) SwapLift.Never else SwapLift.OnMove,
                canSwap = edit::canSwap,
                onLift = { editor.letGo() },
                onSwap = { moved, other -> editor.swap(moved, other, keepsFocus = false) },
                scroll = scroll,
                face = { bar.faces[it] },
            ),
        scroll = scroll,
    ) {
        val current = stringResource(Res.string.mobile_shell_bar_current, listed(namesOf(bar, edit.bar)))
        val hint =
            when {
                !online -> stringResource(Res.string.mobile_shell_bar_offline)
                picked != null -> pickedText(bar, picked)
                edit.more.isEmpty() -> stringResource(Res.string.mobile_shell_bar_only_order)
                else -> stringResource(Res.string.mobile_shell_bar_hint)
            }
        val lastMove =
            when {
                picked != null -> pickedText(bar, picked)
                change is BarChange.Swapped -> listOf(change.moved, change.other).map { nowText(bar, it) }.joinToString(", ")
                change is BarChange.ToDefault -> current
                else -> null
            }
        PanelTitle(
            title = title,
            supporting = hint,
            // The largest text leaves the tabs no room for their names.
            current = current.takeIf { largeText },
            // Offline, the hint is why Done waits, so it is said after the move rather than left out.
            announced = if (lastMove == null || online) lastMove ?: hint else "${lastMove.removeSuffix(".")}. $hint",
            supportingLines = HINT_LINES,
        )
        if (bar.keptFor.isNotEmpty()) {
            val kept = bar.keptFor.values.toList()
            NoteRow(
                text = pluralStringResource(Res.plurals.mobile_shell_bar_kept, kept.size, listed(kept)),
                icon = Res.drawable.ic_circle_dashed,
            )
        }
        OptionTiles(editedTiles(bar) + listOfNotNull(if (hasMembers) lockedMembers() else null))
        OptionRow(
            text = stringResource(Res.string.mobile_shell_bar_use_default),
            icon = Res.drawable.ic_rotate_ccw,
            onClick = editor::useDefault,
            supporting = listed(namesOf(bar, edit.useDefault().bar)),
            enabled = edit.picks != null && !saving,
        )
    }
}

private fun editedTiles(bar: EditedBar): List<OptionTile> =
    bar.edit.more.map { module ->
        OptionTile(
            label = bar.faces.getValue(module.key).label,
            icon = module.tab.icon,
            swap = bar.places[module.key],
            modifier = Modifier.swapCell(bar.editor.drag, module.key),
            onClick = { bar.onTap(module.key) },
        )
    }

@Composable
private fun lockedMembers(): OptionTile {
    val label = stringResource(Res.string.accounts_members_title)
    return OptionTile(label = label, icon = Res.drawable.ic_users, swap = locked(label), onClick = {})
}

@Composable
private fun lockedTab(
    name: StringResource,
    icon: DrawableResource,
): DockTab {
    val label = stringResource(name)
    return DockTab(label = label, icon = icon, selected = false, swap = locked(label), onClick = {})
}

@Composable
private fun locked(label: String) = SwapPlace(SwapLook.Stays, spoken = stringResource(Res.string.mobile_shell_bar_stays, label))

@Composable
private fun pickedText(
    bar: EditedBar,
    picked: String,
): String = stringResource(Res.string.mobile_shell_bar_picked, bar.faces[picked]?.label.orEmpty())

/** Where the module is, as a screen reader says it on its tile: "Shopping, place 1 of 3 in the bar". */
@Composable
private fun placeText(
    edit: BarEdit,
    name: String,
    module: String,
    keptFor: String?,
): String {
    val place = edit.placeOf(module) ?: return stringResource(Res.string.mobile_shell_bar_in_more, name)
    val places = edit.bar.size.toString()
    return if (keptFor == null) {
        stringResource(Res.string.mobile_shell_bar_place, name, place.toString(), places)
    } else {
        stringResource(Res.string.mobile_shell_bar_kept_place, name, place.toString(), places, keptFor)
    }
}

/** Where the module is after a swap: "Notes is in place 2 of 3". */
@Composable
private fun nowText(
    bar: EditedBar,
    module: String,
): String {
    val name = bar.faces[module]?.label.orEmpty()
    val place = bar.edit.placeOf(module) ?: return stringResource(Res.string.mobile_shell_bar_now_in_more, name)
    return stringResource(
        Res.string.mobile_shell_bar_now_in_place,
        name,
        place.toString(),
        bar.edit.bar.size
            .toString(),
    )
}

/** The module's place in the bar, counted from 1, or null when it is in More. */
private fun BarEdit.placeOf(module: String): Int? = bar.indexOfFirst { it.key == module }.takeIf { it >= 0 }?.plus(1)

private fun namesOf(
    bar: EditedBar,
    modules: List<ModuleEntry>,
): List<String> = modules.mapNotNull { bar.faces[it.key]?.label }

@Composable
private fun listed(names: List<String>): String =
    joinNames(names) { rest, last -> stringResource(Res.string.mobile_shell_bar_and, rest, last) }

private const val BAR_EDITOR_PANEL = "edit-bar"

/** The hint keeps the room of its longest text, so the tiles don't move as one is picked. */
private const val HINT_LINES = 2

/** Done steps back while a tile is lifted over it. */
private const val UNDER_LIFTED_ALPHA = 0.35f
