package com.nothomealone.notes.ui.editor

import androidx.compose.ui.text.TextRange

/** The editor at one moment, which undo and redo go back to. */
internal data class EditorSnapshot(
    val document: EditorDocument,
    val selection: TextRange,
    /** Whether the text is still exactly the Markdown last set, unedited. */
    val pristine: Boolean,
)

/** What an edit did, for grouping typing into one step of undo. */
internal enum class EditKind {
    /** Characters typed at the cursor. */
    Typing,

    /** Characters deleted at the cursor. */
    Deleting,

    /** Anything else: Enter, a paste, a replaced word, a format. */
    Other,
}

/**
 * The member's edits, for undo and redo. Typing and deleting at the cursor group into one step per word,
 * as a phone's own text fields do; anything else is a step of its own. Plain Kotlin; [NoteEditorState]
 * keeps its Compose state.
 */
internal class EditHistory(
    private val limit: Int = 200,
) {
    private val undoSteps = ArrayDeque<EditorSnapshot>()
    private val redoSteps = ArrayDeque<EditorSnapshot>()
    private var lastKind: EditKind? = null
    private var lastCursor = -1

    val canUndo: Boolean get() = undoSteps.isNotEmpty()
    val canRedo: Boolean get() = redoSteps.isNotEmpty()

    /**
     * Records an edit made from [before]: a new step, unless it goes on with the typing or deleting the last
     * one did, from where that left the cursor ([cursorBefore]) and not starting a new word.
     */
    fun record(
        before: EditorSnapshot,
        kind: EditKind,
        cursorBefore: Int,
        cursorAfter: Int,
        startsWord: Boolean,
    ) {
        val continues = kind != EditKind.Other && kind == lastKind && cursorBefore == lastCursor && !startsWord
        if (!continues) {
            undoSteps.addLast(before)
            if (undoSteps.size > limit) undoSteps.removeFirst()
        }
        redoSteps.clear()
        lastKind = kind
        lastCursor = cursorAfter
    }

    /** The snapshot to go back to from [current], or null with nothing to undo. */
    fun undo(current: EditorSnapshot): EditorSnapshot? {
        val previous = undoSteps.removeLastOrNull() ?: return null
        redoSteps.addLast(current)
        breakGroup()
        return previous
    }

    /** The snapshot to go forward to from [current], or null with nothing to redo. */
    fun redo(current: EditorSnapshot): EditorSnapshot? {
        val next = redoSteps.removeLastOrNull() ?: return null
        undoSteps.addLast(current)
        breakGroup()
        return next
    }

    /** The next edit starts a step of its own, as after the cursor moves. */
    fun breakGroup() {
        lastKind = null
        lastCursor = -1
    }

    fun clear() {
        undoSteps.clear()
        redoSteps.clear()
        breakGroup()
    }
}
