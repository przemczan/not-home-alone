package com.nothomealone.notes.data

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
 * What a note's actions read (design 8.7), the same on a card and on the open note: whose it is, whether it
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
    /** Every note not archived, in any folder or none: the notes screen (design 8.1). */
    data object All : NotesPlace

    data class Folder(
        val folderId: String,
    ) : NotesPlace

    data object NoFolder : NotesPlace

    data object Archive : NotesPlace
}

/** A folder's name is 1 to 40 characters once trimmed; names may repeat. */
const val FOLDER_NAME_MAX_LENGTH: Int = 40
