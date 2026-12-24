package com.nothomealone.documents.data

import com.nothomealone.api.models.AddDocumentRequest
import com.nothomealone.api.models.ChangeDocumentRemindersRequest
import com.nothomealone.api.models.RenewDocumentRequest
import com.nothomealone.api.models.SaveDocumentRequest
import com.nothomealone.api.models.ShareDocumentRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.datetime.LocalDate

class ApiDocumentsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : DocumentsRepository {
    // Made once, so screens collecting them again share one load.
    override val documents: Flow<LoadState<List<DocumentSummary>>> =
        queryCache.observe(DocumentsQueries.LIST) {
            api()
                .listDocuments()
                .body()
                .documents
                .map { it.toDocumentSummary() }
        }

    override suspend fun refreshDocuments() = queryCache.refresh(DocumentsQueries.LIST)

    override suspend fun search(query: String): List<DocumentSummary> =
        api()
            .listDocuments(query = query)
            .body()
            .documents
            .map { it.toDocumentSummary() }

    override val expiringSoon: Flow<LoadState<ExpiringSoon>> =
        queryCache.observe(DocumentsQueries.EXPIRING_SOON) { api().listDocumentsExpiringSoon().body().toExpiringSoon() }

    override suspend fun refreshExpiringSoon() = queryCache.refresh(DocumentsQueries.EXPIRING_SOON)

    override val members: Flow<LoadState<List<DocumentMember>>> =
        queryCache.observe(DocumentsQueries.MEMBERS) {
            api()
                .listDocumentMembers()
                .body()
                .members
                .mapNotNull { it.toDocumentMember() }
        }

    override suspend fun refreshMembers() = queryCache.refresh(DocumentsQueries.MEMBERS)

    override fun document(documentId: String): Flow<LoadState<FamilyDocument>> =
        queryCache.observe(DocumentsQueries.document(documentId)) {
            api().getDocument(documentId).body().toFamilyDocument(origin())
        }

    override suspend fun refreshDocument(documentId: String) = queryCache.refresh(DocumentsQueries.document(documentId))

    override suspend fun latest(documentId: String): FamilyDocument {
        val latest = api().getDocument(documentId).body().toFamilyDocument(origin())
        changed(documentId)
        return latest
    }

    override suspend fun add(content: DocumentContent): FamilyDocument {
        val request =
            AddDocumentRequest(
                title = content.title,
                fileIds = content.fileIds,
                note = content.note,
                expiresOn = content.expiresOn,
                category = AddDocumentRequest.Category.entries.first { it.value == content.category.key },
            )
        val added = api().addDocument(request).body().toFamilyDocument(origin())
        changed(added.summary.id)
        return added
    }

    override suspend fun save(
        documentId: String,
        content: DocumentContent,
        baseVersion: Long,
    ): FamilyDocument {
        val request =
            SaveDocumentRequest(
                title = content.title,
                category = SaveDocumentRequest.Category.entries.first { it.value == content.category.key },
                note = content.note,
                expiresOn = content.expiresOn,
                fileIds = content.fileIds,
                baseVersion = baseVersion,
            )
        val saved = api().saveDocument(documentId, request).body().toFamilyDocument(origin())
        changed(documentId)
        return saved
    }

    override suspend fun renew(
        documentId: String,
        expiresOn: LocalDate,
        fileIds: List<String>,
        baseVersion: Long,
    ): FamilyDocument {
        val request = RenewDocumentRequest(expiresOn = expiresOn, fileIds = fileIds, baseVersion = baseVersion)
        val renewed = api().renewDocument(documentId, request).body().toFamilyDocument(origin())
        changed(documentId)
        return renewed
    }

    // Its answer isn't kept: a member standing in for a removed owner may have left themselves out.
    override suspend fun share(
        documentId: String,
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    ) {
        val request =
            ShareDocumentRequest(
                sharing = ShareDocumentRequest.Sharing.entries.first { it.value == sharing.key },
                chosenMemberIds = chosenMemberIds,
            )
        api().shareDocument(documentId, request)
        changed(documentId)
    }

    override suspend fun changeReminders(
        documentId: String,
        reminders: List<ReminderChoice>,
        remindedMemberIds: List<String>,
    ) {
        val request =
            ChangeDocumentRemindersRequest(
                reminders =
                    reminders.map { choice ->
                        ChangeDocumentRemindersRequest.Reminders.entries.first { it.value == choice.key }
                    },
                remindedMemberIds = remindedMemberIds,
            )
        api().changeDocumentReminders(documentId, request)
        changed(documentId)
    }

    private val deletedTitles = MutableSharedFlow<String>(extraBufferCapacity = 1)
    override val deleted: Flow<String> = deletedTitles.asSharedFlow()

    override suspend fun delete(document: DocumentSummary) {
        api().deleteDocument(document.id)
        changed(document.id)
        deletedTitles.tryEmit(document.title)
    }

    private fun changed(documentId: String) {
        queryCache.invalidate(DocumentsQueries.LIST)
        queryCache.invalidate(DocumentsQueries.EXPIRING_SOON)
        queryCache.invalidate(DocumentsQueries.document(documentId))
    }

    private fun api() = signedInApi.api()

    private fun origin(): String = signedInApi.api { origin, _ -> origin }
}
