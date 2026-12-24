package com.nothomealone.documents.data

import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.LocalDate

/**
 * The household's documents (docs/documents/spec.md) through the QueryCache, in memory only: nothing is kept on the
 * phone, so a member who loses sight of a document loses it here too. A live event invalidates what it makes out of
 * date; a change made here invalidates what it changes.
 */
interface DocumentsRepository {
    /** Every document the member sees, in the list's order. */
    val documents: Flow<LoadState<List<DocumentSummary>>>

    suspend fun refreshDocuments()

    /** The documents whose title, category's name or note have words starting as [query]'s do. */
    suspend fun search(query: String): List<DocumentSummary>

    /** What Today lists. */
    val expiringSoon: Flow<LoadState<ExpiringSoon>>

    suspend fun refreshExpiringSoon()

    /** The members who can open Documents, by display name. */
    val members: Flow<LoadState<List<DocumentMember>>>

    suspend fun refreshMembers()

    /** One document; not found once it is deleted or hidden from the member. */
    fun document(documentId: String): Flow<LoadState<FamilyDocument>>

    suspend fun refreshDocument(documentId: String)

    /** The document as the server has it now, read past the cache; it throws when it can't be read. */
    suspend fun latest(documentId: String): FamilyDocument

    /** Adds a private document from finished uploads. */
    suspend fun add(content: DocumentContent): FamilyDocument

    /** Saves the whole content over [baseVersion]; a file left out is deleted for good. */
    suspend fun save(
        documentId: String,
        content: DocumentContent,
        baseVersion: Long,
    ): FamilyDocument

    /** Gives it a new date and new files; the old ones become an earlier version. */
    suspend fun renew(
        documentId: String,
        expiresOn: LocalDate,
        fileIds: List<String>,
        baseVersion: Long,
    ): FamilyDocument

    /** [chosenMemberIds] only with [DocumentSharing.Chosen]. */
    suspend fun share(
        documentId: String,
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    )

    suspend fun changeReminders(
        documentId: String,
        reminders: List<ReminderChoice>,
        remindedMemberIds: List<String>,
    )

    suspend fun delete(document: DocumentSummary)

    /** The title of each document deleted here, as it is. */
    val deleted: Flow<String>
}

/** The documents' QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object DocumentsQueries {
    const val ROOT = ModuleKeys.DOCUMENTS
    const val LIST = "$ROOT/list"
    const val EXPIRING_SOON = "$ROOT/expiring-soon"
    const val MEMBERS = "$ROOT/members"

    /** Every document; [document] names one. */
    const val DOCUMENT = "$ROOT/document"

    fun document(documentId: String): String = "$DOCUMENT/$documentId"
}
