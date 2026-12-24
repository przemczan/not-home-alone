package com.nothomealone.documents.ui.form

import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentContent
import com.nothomealone.documents.data.FamilyDocument
import kotlinx.datetime.LocalDate
import kotlinx.serialization.Serializable

/** What a document's form holds besides its files, as typed. */
@Serializable
data class DocumentDraft(
    val title: String = "",
    val category: DocumentCategory = DocumentCategory.Other,
    val expiresOn: LocalDate? = null,
    val note: String = "",
) {
    /** Whether saving either would store the same. */
    fun isSameAs(other: DocumentDraft): Boolean = trimmed() == other.trimmed()

    /**
     * This draft over a document [saved] meanwhile: the fields the member changed since [started] stay theirs, and the
     * others take what was saved, so saving over it undoes no more than it must.
     */
    fun rebased(
        started: DocumentDraft,
        saved: DocumentDraft,
    ): DocumentDraft =
        DocumentDraft(
            title = if (title == started.title) saved.title else title,
            category = if (category == started.category) saved.category else category,
            expiresOn = if (expiresOn == started.expiresOn) saved.expiresOn else expiresOn,
            note = if (note == started.note) saved.note else note,
        )

    /** What is sent, with the files of [fileIds]. */
    fun toContent(fileIds: List<String>): DocumentContent =
        trimmed().run { DocumentContent(title = title, category = category, note = note, expiresOn = expiresOn, fileIds = fileIds) }

    private fun trimmed(): DocumentDraft = copy(title = title.trim(), note = note.trim())
}

fun documentDraftOf(document: FamilyDocument): DocumentDraft =
    DocumentDraft(
        title = document.summary.title,
        category = document.summary.category,
        expiresOn = document.summary.expiresOn,
        note = document.note,
    )
