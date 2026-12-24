package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.tasks.data.TASK_POINTS_MAX

/** What the task form picks in a panel of its own over the form, which Back returns to. */
internal sealed interface TaskPicker {
    /** The due date and its time; asked for the time, one is picked already ([withTime]). */
    data class Due(
        val withTime: Boolean = false,
    ) : TaskPicker

    data object Repeat : TaskPicker

    /** The step of this key: its words, its place and its removal. */
    data class Step(
        val key: Int,
    ) : TaskPicker
}

/** The fields that wait under "Add more" and open in the form itself; the others open their picker. */
internal enum class TaskExtra { Description, Steps, Category, Priority, Private }

/** How many points a tap on less or more goes by; any other number is typed. */
private const val POINTS_STEP = 5

/**
 * What the form's panel holds apart from the draft. It lives outside the panel's content, which is another one while
 * a picker is open: the texts as typed, the fields added, the picker open and how far the form is scrolled.
 */
@Stable
internal class TaskFormFields(
    val opened: TaskDraft,
    isNew: Boolean,
) {
    val title = TextFieldState(opened.title)
    val description = TextFieldState(opened.description)
    val points = TextFieldState(opened.points)

    /** The step being typed, added with the keyboard's Next, or by saving. */
    val newStep = TextFieldState()
    val scroll = ScrollState(0)
    var picker: TaskPicker? by mutableStateOf(null)
        private set
    var added: Set<TaskExtra> by mutableStateOf(emptySet())
        private set

    var focusesTitle by mutableStateOf(isNew && opened.title.isEmpty())
        private set

    /** The field just added, which takes the focus. */
    var focused: TaskExtra? by mutableStateOf(null)
        private set

    fun open(picker: TaskPicker) {
        this.picker = picker
        // Back from a picker, the keyboard stays away.
        focusesTitle = false
        focused = null
    }

    fun closePicker() {
        picker = null
    }

    fun add(extra: TaskExtra) {
        added = added + extra
        focused = extra
    }

    /** The points [by] steps further, on a whole step; null when there is no further to go. */
    fun steppedPoints(by: Int): (() -> Unit)? {
        val now = (points.text.toString().toIntOrNull() ?: 0).coerceIn(0, TASK_POINTS_MAX)
        val from = if (by > 0) now / POINTS_STEP else (now + POINTS_STEP - 1) / POINTS_STEP
        val next = (from + by) * POINTS_STEP
        return if (next in 0..TASK_POINTS_MAX) ({ points.setTextAndPlaceCursorAtEnd(next.toString()) }) else null
    }

    /** [draft] with the texts as typed. */
    fun writeTo(draft: TaskDraft): TaskDraft =
        draft.copy(title = title.text.toString(), description = description.text.toString(), points = points.text.toString())
}
