package com.nothomealone.documents

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentActions
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentContent
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentMember
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.ReminderChoice
import io.ktor.http.Headers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.LocalDate
import kotlin.time.Instant

/**
 * A [DocumentsRepository] the tests drive: the states are theirs to set, each change is recorded in [calls], such as
 * `save d1 v3 a,b`, and [failures] are thrown by the next changes, one each.
 */
class FakeDocumentsRepository(
    /** The document as the server has it: what a change answers and [latest] reads. */
    var stored: FamilyDocument = document(),
) : DocumentsRepository {
    val calls = mutableListOf<String>()
    val failures = ArrayDeque<Exception>()
    val documentsState = MutableStateFlow<LoadState<List<DocumentSummary>>>(LoadState.Loading)
    val expiringSoonState = MutableStateFlow<LoadState<ExpiringSoon>>(LoadState.Loading)
    val membersState = MutableStateFlow<LoadState<List<DocumentMember>>>(LoadState.Loading)
    val documentState = MutableStateFlow<LoadState<FamilyDocument>>(LoadState.Loading)
    var found: List<DocumentSummary> = emptyList()

    override val documents: Flow<LoadState<List<DocumentSummary>>> = documentsState

    override suspend fun refreshDocuments() = record("refresh list")

    override suspend fun search(query: String): List<DocumentSummary> = found.also { record("search $query") }

    override val expiringSoon: Flow<LoadState<ExpiringSoon>> = expiringSoonState

    override suspend fun refreshExpiringSoon() = record("refresh expiring soon")

    override val members: Flow<LoadState<List<DocumentMember>>> = membersState

    override suspend fun refreshMembers() = record("refresh members")

    override fun document(documentId: String): Flow<LoadState<FamilyDocument>> = documentState

    override suspend fun refreshDocument(documentId: String) = record("refresh $documentId")

    override suspend fun latest(documentId: String): FamilyDocument = stored.also { record("latest $documentId") }

    override suspend fun add(content: DocumentContent): FamilyDocument =
        stored.also { record("add ${content.title} ${content.fileIds.joinToString(",")}") }

    override suspend fun save(
        documentId: String,
        content: DocumentContent,
        baseVersion: Long,
    ): FamilyDocument = stored.also { record("save $documentId v$baseVersion ${content.title} ${content.fileIds.joinToString(",")}") }

    override suspend fun renew(
        documentId: String,
        expiresOn: LocalDate,
        fileIds: List<String>,
        baseVersion: Long,
    ): FamilyDocument = stored.also { record("renew $documentId v$baseVersion $expiresOn ${fileIds.joinToString(",")}") }

    override suspend fun share(
        documentId: String,
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    ) = record("share $documentId ${sharing.key} ${chosenMemberIds.joinToString(",")}")

    override suspend fun changeReminders(
        documentId: String,
        reminders: List<ReminderChoice>,
        remindedMemberIds: List<String>,
    ) = record("remind $documentId ${reminders.joinToString(",") { it.key }} ${remindedMemberIds.joinToString(",")}")

    override val deleted = MutableSharedFlow<String>(extraBufferCapacity = 1)

    override suspend fun delete(document: DocumentSummary) {
        record("delete ${document.id}")
        deleted.emit(document.title)
    }

    private fun record(call: String) {
        calls += call
        failures.removeFirstOrNull()?.let { throw it }
    }

    companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-22T09:00:00Z")

        fun <T> loaded(
            data: T,
            staleError: Exception? = null,
        ): LoadState<T> = LoadState.Content(data, LOADED_AT, staleError)

        fun problem(
            status: Int,
            type: String = "about:blank",
            reasons: List<String> = emptyList(),
        ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = status, reasons = reasons), Headers.Empty)

        val changedSince get() = problem(409, "/problems/document-changed-since")

        fun file(
            id: String,
            photo: Boolean = false,
        ): DocumentFile {
            val name = if (photo) "$id.jpg" else "$id.pdf"
            val copy = "/files/$id/copy".takeIf { photo }
            return DocumentFile(id, name, if (photo) "image/jpeg" else "application/pdf", 1_200_000, "/files/$id", copy, copy, null, null)
        }

        fun document(
            id: String = "d1",
            title: String = "Car inspection",
            version: Long = 1,
            expiresOn: LocalDate? = LocalDate(2027, 1, 3),
            files: List<DocumentFile> = listOf(file("a"), file("b")),
            note: String = "",
        ) = FamilyDocument(
            summary =
                DocumentSummary(
                    id = id,
                    ownerId = "anna",
                    title = title,
                    category = DocumentCategory.Car,
                    expiresOn = expiresOn,
                    sharing = DocumentSharing.Family,
                    chosenMemberIds = emptyList(),
                ),
            version = version,
            updatedAt = LOADED_AT,
            updatedBy = "anna",
            actions = DocumentActions(edit = true, share = true, remind = true, makePrivate = true, delete = true),
            note = note,
            reminders = listOf(ReminderChoice.OneWeek, ReminderChoice.OneMonth),
            remindedMemberIds = emptyList(),
            files = files,
            history = emptyList(),
        )
    }
}
