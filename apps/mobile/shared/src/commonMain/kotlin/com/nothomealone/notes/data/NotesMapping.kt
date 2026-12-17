package com.nothomealone.notes.data

import com.nothomealone.api.models.ChangeNoteFolder200Response
import com.nothomealone.api.models.FileNote200Response
import com.nothomealone.api.models.GetNote200Response
import com.nothomealone.api.models.ListNoteFolders200ResponseFoldersInner
import com.nothomealone.api.models.ListNotes200ResponseNotesInner
import com.nothomealone.api.models.MakeNoteFolder201Response
import com.nothomealone.api.models.SaveNote200Response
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
        checklistCount = checklistCount,
        checklistTickedCount = checklistTickedCount,
    )

// The generator makes one class per route for the same note; each maps through the fields they share.

internal fun GetNote200Response.toNote(): Note =
    noteOf(id, ownerId, title, shared, updatedAt, updatedBy, colour?.value, folderId, pinned, archived, version, text)

internal fun FileNote200Response.toNote(): Note =
    noteOf(id, ownerId, title, shared, updatedAt, updatedBy, colour?.value, folderId, pinned, archived, version, text)

internal fun SaveNote200Response.toNote(): Note =
    noteOf(id, ownerId, title, shared, updatedAt, updatedBy, colour?.value, folderId, pinned, archived, version, text)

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
    )

internal fun ListNoteFolders200ResponseFoldersInner.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount) }

internal fun MakeNoteFolder201Response.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount) }

internal fun ChangeNoteFolder200Response.toNoteFolder(): NoteFolder? =
    id?.let { folderId -> NoteFolder(folderId, name, NoteColour.fromApiValue(colour.value), noteCount) }
