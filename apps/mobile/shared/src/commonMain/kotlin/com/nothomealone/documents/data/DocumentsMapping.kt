package com.nothomealone.documents.data

import com.nothomealone.api.models.AddDocument201Response
import com.nothomealone.api.models.AddDocument201ResponseFilesInner
import com.nothomealone.api.models.AddDocument201ResponseHistoryInner
import com.nothomealone.api.models.AddDocument201ResponseHistoryInnerFilesInner
import com.nothomealone.api.models.GetDocument200Response
import com.nothomealone.api.models.ListDocumentMembers200ResponseMembersInner
import com.nothomealone.api.models.ListDocuments200ResponseDocumentsInner
import com.nothomealone.api.models.ListDocuments200ResponseDocumentsInnerActions
import com.nothomealone.api.models.ListDocumentsExpiringSoon200Response
import com.nothomealone.api.models.ListDocumentsExpiringSoon200ResponseDocumentsInner

// The generator makes a class of its own for each answer holding the same document, so each is mapped here.

internal fun ListDocuments200ResponseDocumentsInner.toDocumentSummary(): DocumentSummary =
    DocumentSummary(id, ownerId, title, categoryOf(category.value), expiresOn, sharingOf(sharing.value), chosenMemberIds.filterNotNull())

private fun ListDocumentsExpiringSoon200ResponseDocumentsInner.toDocumentSummary(): DocumentSummary =
    DocumentSummary(id, ownerId, title, categoryOf(category.value), expiresOn, sharingOf(sharing.value), chosenMemberIds)

internal fun ListDocumentsExpiringSoon200Response.toExpiringSoon(): ExpiringSoon =
    ExpiringSoon(documents.map { it.toDocumentSummary() }, total.toInt())

internal fun ListDocumentMembers200ResponseMembersInner.toDocumentMember(): DocumentMember? =
    memberId?.let { DocumentMember(it, displayName) }

/** The document, its files' paths made whole URLs against [origin]. */
internal fun GetDocument200Response.toFamilyDocument(origin: String): FamilyDocument =
    FamilyDocument(
        summary =
            DocumentSummary(id, ownerId, title, categoryOf(category.value), expiresOn, sharingOf(sharing.value), chosenMemberIds),
        version = version,
        updatedAt = updatedAt,
        updatedBy = updatedBy,
        actions = actions.toDocumentActions(),
        note = note,
        reminders = reminders.map { reminderOf(it.value) }.sorted(),
        remindedMemberIds = remindedMemberIds,
        files = files.map { it.toDocumentFile(origin) },
        history = history.map { it.toEarlierVersion(origin) },
    )

internal fun AddDocument201Response.toFamilyDocument(origin: String): FamilyDocument =
    FamilyDocument(
        summary =
            DocumentSummary(id, ownerId, title, categoryOf(category.value), expiresOn, sharingOf(sharing.value), chosenMemberIds),
        version = version,
        updatedAt = updatedAt,
        updatedBy = updatedBy,
        actions = actions.toDocumentActions(),
        note = note,
        reminders = reminders.map { reminderOf(it.value) }.sorted(),
        remindedMemberIds = remindedMemberIds.filterNotNull(),
        files = files.map { it.toDocumentFile(origin) },
        history = history.map { it.toEarlierVersion(origin) },
    )

private fun ListDocuments200ResponseDocumentsInnerActions.toDocumentActions(): DocumentActions =
    DocumentActions(edit = edit, share = share, remind = remind, makePrivate = makePrivate, delete = delete)

private fun AddDocument201ResponseHistoryInner.toEarlierVersion(origin: String): EarlierVersion =
    EarlierVersion(id, expiresOn, files.map { it.toDocumentFile(origin) }, renewedBy, renewedAt)

private fun AddDocument201ResponseHistoryInnerFilesInner.toDocumentFile(origin: String): DocumentFile =
    DocumentFile(
        id = id,
        name = name,
        mediaType = mediaType,
        size = propertySize,
        url = origin + downloadUrl,
        thumbnailUrl = thumbnailUrl?.let { origin + it },
        displayUrl = displayUrl?.let { origin + it },
        width = width?.toInt(),
        height = height?.toInt(),
    )

private fun AddDocument201ResponseFilesInner.toDocumentFile(origin: String): DocumentFile =
    DocumentFile(
        id = id,
        name = name,
        mediaType = mediaType,
        size = propertySize,
        url = origin + downloadUrl,
        thumbnailUrl = thumbnailUrl?.let { origin + it },
        displayUrl = displayUrl?.let { origin + it },
        width = width?.toInt(),
        height = height?.toInt(),
    )

private fun categoryOf(key: String): DocumentCategory = DocumentCategory.entries.first { it.key == key }

private fun sharingOf(key: String): DocumentSharing = DocumentSharing.entries.first { it.key == key }

private fun reminderOf(key: String): ReminderChoice = ReminderChoice.entries.first { it.key == key }
