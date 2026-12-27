package com.nothomealone.notes.data

import com.nothomealone.madethrough.MadeThrough
import kotlin.time.Instant

/** The eight colours a note or a folder may have, by the server's names (docs/notes/spec.md). */
enum class NoteColour(
    val apiValue: String,
) {
    Red("red"),
    Orange("orange"),
    Yellow("yellow"),
    Green("green"),
    Teal("teal"),
    Blue("blue"),
    Violet("violet"),
    Pink("pink"),
    ;

    companion object {
        fun fromApiValue(value: String): NoteColour = entries.first { it.apiValue == value }
    }
}

/**
 * What a note's actions read, the same on a card and on the open note: whose it is, whether it
 * is shared, its colour, and the viewer's own filing of it.
 */
sealed interface NoteDetails {
    val id: String
    val ownerId: String

    /** Empty when it has none: it shows as "Untitled". */
    val title: String

    /** The family sees it; false while it is private. */
    val shared: Boolean
    val colour: NoteColour?
    val folderId: String?
    val pinned: Boolean
    val archived: Boolean
    val madeThrough: MadeThrough
}

/**
 * A note as the notes list shows it: [preview] is the first characters of its Markdown, which
 * [plainPreview] makes plain text. [pinned], [archived] and [folderId] are the viewer's own filing.
 */
data class NoteSummary(
    override val id: String,
    override val ownerId: String,
    override val title: String,
    override val shared: Boolean,
    val updatedAt: Instant,
    /** The member who saved it last. */
    val updatedBy: String,
    override val colour: NoteColour?,
    override val folderId: String?,
    override val pinned: Boolean,
    override val archived: Boolean,
    val preview: String,
    val checklistCount: Int,
    val checklistTickedCount: Int,
    override val madeThrough: MadeThrough = MadeThrough.Directly,
) : NoteDetails

/** One note, its text in Markdown, as the note screen shows it. */
data class Note(
    override val id: String,
    override val ownerId: String,
    override val title: String,
    override val shared: Boolean,
    val updatedAt: Instant,
    val updatedBy: String,
    override val colour: NoteColour?,
    override val folderId: String?,
    override val pinned: Boolean,
    override val archived: Boolean,
    /** The version of its title and text, which a save names (docs/notes/decisions/0003). */
    val version: Int,
    val text: String,
    override val madeThrough: MadeThrough = MadeThrough.Directly,
    val createdAt: Instant? = null,
) : NoteDetails

/** One of the member's own folders, with how many notes they see in it, archived ones left out. */
data class NoteFolder(
    val id: String,
    val name: String,
    val colour: NoteColour,
    val noteCount: Int,
)

/** Where in their notebook the member looks: every note, a folder of theirs, No folder or the Archive. */
sealed interface NotesPlace {
    /** Every note not archived, in any folder or none: the notes screen. */
    data object All : NotesPlace

    data class Folder(
        val folderId: String,
    ) : NotesPlace

    data object NoFolder : NotesPlace

    data object Archive : NotesPlace
}

/**
 * One item of a note's checklist, a row of its own rather than Markdown, saved on its own outside the
 * version check (docs/notes/spec.md, Editing at the same time).
 */
data class ChecklistItem(
    val id: String,
    val noteId: String,
    val text: String,
    /** 0, or 1 for an item indented one level. */
    val indent: Int,
    /** Who ticked it; null while it isn't ticked. */
    val tickedBy: String?,
) {
    val ticked: Boolean get() = tickedBy != null
}

/** A checklist item of a note not made yet, or of a version: its text and indent, in the list's order. */
data class NewChecklistItem(
    val text: String,
    val indent: Int = 0,
)

/** Whether a version was a save of the title and text, or a restore of an older version. */
enum class NoteVersionKind { Save, Restore }

/** A version of a note as History lists it (docs/notes/decisions/0004). */
data class NoteVersionSummary(
    val id: String,
    /** Numbered per note, never reused. */
    val number: Int,
    val kind: NoteVersionKind,
    /** The version a restore brought back; null for a save. */
    val restoredFromNumber: Int?,
    val savedBy: String,
    val savedAt: Instant,
    val title: String,
)

/** One version of a note, whole: its title, its text in Markdown and its checklist items with their ticks. */
data class NoteVersion(
    val summary: NoteVersionSummary,
    val text: String,
    val checklistItems: List<NoteVersionItem>,
)

/** A checklist item as a version holds it. */
data class NoteVersionItem(
    val text: String,
    val indent: Int,
    val ticked: Boolean,
)

/** A folder's name is 1 to 40 characters once trimmed; names may repeat. */
const val FOLDER_NAME_MAX_LENGTH: Int = 40

/** A note's title is at most 200 characters (packages/contracts NOTE_TITLE_MAX_LENGTH). */
const val NOTE_TITLE_MAX_LENGTH: Int = 200

/** An item's text is 1 to 200 characters once trimmed (CHECKLIST_ITEM_TEXT_MAX_LENGTH). */
const val CHECKLIST_ITEM_TEXT_MAX_LENGTH: Int = 200

/** A note holds at most 200 checklist items (CHECKLIST_MAX_ITEMS). */
const val CHECKLIST_MAX_ITEMS: Int = 200

/** An item is indented one level at most (CHECKLIST_MAX_INDENT). */
const val CHECKLIST_MAX_INDENT: Int = 1
