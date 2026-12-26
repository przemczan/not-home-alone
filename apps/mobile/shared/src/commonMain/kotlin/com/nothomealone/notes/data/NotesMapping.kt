package com.nothomealone.notes.data

import com.nothomealone.api.models.ChangeNoteFolder200Response
import com.nothomealone.api.models.CreateNote201Response
import com.nothomealone.api.models.FileNote200Response
import com.nothomealone.api.models.GetNote200Response
import com.nothomealone.api.models.GetNoteVersion200Response
import com.nothomealone.api.models.ListChecklistItems200ResponseItemsInner
import com.nothomealone.api.models.ListNoteFolders200ResponseFoldersInner
import com.nothomealone.api.models.ListNoteVersions200ResponseVersionsInner
import com.nothomealone.api.models.ListNotes200ResponseNotesInner
import com.nothomealone.api.models.MakeNoteFolder201Response
import com.nothomealone.api.models.SaveNote200Response
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.madeThroughOf
import kotlin.time.Instant

internal fun ListNotes200ResponseNotesInner.toNoteSummary(): NoteSummary =
    NoteSummary(
        id = id,
        ownerId = ownerId,
        title = title,
        shared = shared,
        updatedAt = updatedAt,
        updatedBy = updatedBy,
        colour = colour?.let { NoteColour.fromApiValue(it.value) },
        folderId = folderId,
        pinned = pinned,
        archived = archived,
        preview = preview,
        checklistCount = checklistCount.toInt(),
        checklistTickedCount = checklistTickedCount.toInt(),
        madeThrough = madeThroughOf(addedThrough, changedThrough),
    )

// The generator makes one class per route for the same note; each maps through the fields they share.

internal fun GetNote200Response.toNote(): Note =
    noteOf(
        id,
        ownerId,
        title,
        shared,
        updatedAt,
        updatedBy,
        colour?.value,
        folderId,
        pinned,
        archived,
        version.toInt(),
        text,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
    )

internal fun FileNote200Response.toNote(): Note =
    noteOf(
        id,
        ownerId,
        title,
        shared,
        updatedAt,
        updatedBy,
        colour?.value,
        folderId,
        pinned,
        archived,
        version.toInt(),
        text,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
    )

internal fun SaveNote200Response.toNote(): Note =
    noteOf(
        id,
        ownerId,
        title,
        shared,
        updatedAt,
        updatedBy,
        colour?.value,
        folderId,
        pinned,
        archived,
        version.toInt(),
        text,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
    )

private fun noteOf(
    id: String,
    ownerId: String,
    title: String,
    shared: Boolean,
    updatedAt: Instant,
    updatedBy: String,
    colour: String?,
    folderId: String?,
    pinned: Boolean,
    archived: Boolean,
    version: Int,
    text: String,
    madeThrough: MadeThrough,
    createdAt: Instant,
): Note =
    Note(
        id = id,
        ownerId = ownerId,
        title = title,
        shared = shared,
        updatedAt = updatedAt,
        updatedBy = updatedBy,
        colour = colour?.let(NoteColour::fromApiValue),
        folderId = folderId,
        pinned = pinned,
        archived = archived,
        version = version,
        text = text,
        madeThrough = madeThrough,
        createdAt = createdAt,
    )

internal fun CreateNote201Response.toNote(): Note =
    noteOf(
        id,
        ownerId,
        title,
        shared,
        updatedAt,
        updatedBy,
        colour?.value,
        folderId,
        pinned,
        archived,
        version.toInt(),
        text,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
    )

internal fun ListChecklistItems200ResponseItemsInner.toChecklistItem(): ChecklistItem =
    ChecklistItem(id = id, noteId = noteId, text = text, indent = indent, tickedBy = tickedBy)

internal fun ListNoteVersions200ResponseVersionsInner.toNoteVersionSummary(): NoteVersionSummary =
    NoteVersionSummary(
        id = id,
        number = number.toInt(),
        kind = versionKindOf(kind.value),
        restoredFromNumber = restoredFromNumber?.toInt(),
        savedBy = savedBy,
        savedAt = savedAt,
        title = title,
    )

internal fun GetNoteVersion200Response.toNoteVersion(): NoteVersion =
    NoteVersion(
        summary =
            NoteVersionSummary(
                id = id,
                number = number.toInt(),
                kind = versionKindOf(kind.value),
                restoredFromNumber = restoredFromNumber?.toInt(),
                savedBy = savedBy,
                savedAt = savedAt,
                title = title,
            ),
        text = text,
        checklistItems =
            checklistItems
                .sortedBy { it.position }
                .map { NoteVersionItem(text = it.text, indent = it.indent, ticked = it.ticked) },
    )

private fun versionKindOf(value: String): NoteVersionKind = if (value == "restore") NoteVersionKind.Restore else NoteVersionKind.Save

internal fun ListNoteFolders200ResponseFoldersInner.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount.toInt()) }

internal fun MakeNoteFolder201Response.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount.toInt()) }

internal fun ChangeNoteFolder200Response.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount.toInt()) }
