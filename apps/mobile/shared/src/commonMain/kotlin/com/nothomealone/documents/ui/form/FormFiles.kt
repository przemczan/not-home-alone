package com.nothomealone.documents.ui.form

import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.MAX_FILES_PER_DOCUMENT
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import kotlinx.serialization.Serializable

/** A file of a document's form, as its row shows it. */
sealed interface FormFile {
    val id: String

    /** One the form itself holds, and keeps when Android ends the app; the upload queue holds the picked ones. */
    @Serializable
    sealed interface Held : FormFile

    /** One the document has now; a [removed] one is deleted for good when the form is saved. */
    @Serializable
    data class Stored(
        val file: DocumentFile,
        val removed: Boolean = false,
    ) : Held {
        override val id: String get() = file.id
    }

    /** One picked here, being sent or sent. */
    data class Picked(
        val upload: Upload,
    ) : FormFile {
        override val id: String get() = upload.id
    }

    /** One the server can't read as a photo or a PDF: it is named, and never saved with the form. */
    @Serializable
    data class Refused(
        override val id: String,
        val name: String,
    ) : Held
}

/**
 * The files of a document's form in the order the document will show them, as the member arranged them. The picked
 * ones live in the upload queue; [with] draws them in, after the rest until they are moved.
 */
@Serializable
data class FormFileOrder(
    private val places: List<Place>,
    /** Whether the member removed, moved or lost a file; a picked one counts by itself. */
    private val rearranged: Boolean = false,
) {
    /** A file's place in the order; a picked one is only named, as the queue holds it. */
    @Serializable
    sealed interface Place {
        @Serializable
        data class Held(
            val file: FormFile.Held,
        ) : Place

        @Serializable
        data class OfUpload(
            val uploadId: String,
        ) : Place
    }

    /** The form's files with [uploads], its tray as the queue has it now, and how many picked ones are still [coming] to it. */
    fun with(
        uploads: List<Upload>,
        coming: Int = 0,
    ): FormFiles {
        val byId = uploads.associateBy { it.id }
        val placed =
            places.mapNotNull { place ->
                when (place) {
                    is Place.Held -> place.file
                    is Place.OfUpload -> byId[place.uploadId]?.let(FormFile::Picked)
                }
            }
        val placedIds = placed.map { it.id }.toSet()
        return FormFiles(
            files = placed + uploads.filter { it.id !in placedIds }.map(FormFile::Picked),
            changed = rearranged || uploads.isNotEmpty() || coming > 0,
            coming = coming,
        )
    }

    /** Marks a file the document has to be deleted once saved, or lets go of a refused one; the queue removes a picked one. */
    fun removed(fileId: String): FormFileOrder =
        when (val file = heldFile(fileId)) {
            is FormFile.Stored -> replaced(fileId, file.copy(removed = true)).copy(rearranged = true)
            is FormFile.Refused -> copy(places = places.filterNot { it is Place.Held && it.file.id == fileId })
            else -> this
        }

    /** Keeps a file marked to be deleted after all. */
    fun kept(fileId: String): FormFileOrder =
        (heldFile(fileId) as? FormFile.Stored)?.let { replaced(fileId, it.copy(removed = false)) } ?: this

    /** Moves a file of [shown] to the place [to] among them. */
    fun moved(
        shown: List<FormFile>,
        fileId: String,
        to: Int,
    ): FormFileOrder {
        val from = shown.indexOfFirst { it.id == fileId }
        if (from == -1 || to !in shown.indices || from == to) return this
        val next = shown.toMutableList().apply { add(to, removeAt(from)) }
        return FormFileOrder(next.map(::placeOf), rearranged = true)
    }

    /** Puts the name of [upload], which the server can't read, in its place among [shown]; the queue lets go of the file. */
    fun refused(
        shown: List<FormFile>,
        upload: Upload,
    ): FormFileOrder =
        copy(
            places =
                shown.map { file ->
                    if (file.id == upload.id) Place.Held(FormFile.Refused(upload.id, upload.name)) else placeOf(file)
                },
        )

    /**
     * Follows a document saved meanwhile, whose files were [started]. Files the member left alone become the [saved]
     * ones, in their order. Otherwise those gone since leave the form, and those added join it after the rest, as a file
     * a save leaves out is deleted for good.
     */
    fun rebased(
        shown: List<FormFile>,
        started: List<DocumentFile>,
        saved: List<DocumentFile>,
    ): FormFileOrder {
        if (shown == started.map { FormFile.Stored(it) }) return formFileOrderOf(saved)
        val still = shown.filter { file -> file !is FormFile.Stored || saved.any { it.id == file.id } }
        val added = saved.filter { file -> shown.none { it.id == file.id } }.map { FormFile.Stored(it) }
        return copy(places = (still + added).map(::placeOf))
    }

    private fun heldFile(fileId: String): FormFile.Held? = places.filterIsInstance<Place.Held>().find { it.file.id == fileId }?.file

    private fun replaced(
        fileId: String,
        by: FormFile.Held,
    ): FormFileOrder = copy(places = places.map { if (it is Place.Held && it.file.id == fileId) Place.Held(by) else it })

    private fun placeOf(file: FormFile): Place =
        when (file) {
            is FormFile.Held -> Place.Held(file)
            is FormFile.Picked -> Place.OfUpload(file.id)
        }
}

/** A form that starts with the document's [stored] files, or with none. */
fun formFileOrderOf(stored: List<DocumentFile> = emptyList()): FormFileOrder =
    FormFileOrder(stored.map { FormFileOrder.Place.Held(FormFile.Stored(it)) })

/** A form's [files] as they stand, and what they let it do. */
data class FormFiles(
    val files: List<FormFile> = emptyList(),
    /** Whether the member added, removed or moved a file. */
    val changed: Boolean = false,
    /** How many picked files are still being copied, before they join [files]; the form waits for them. */
    val coming: Int = 0,
) {
    /** Those the document will have: neither removed, refused nor too large to store. */
    private val kept: List<FormFile> = files.filter { it.isKept() }
    private val picked: List<Upload> = kept.mapNotNull { (it as? FormFile.Picked)?.upload }

    /** How many the document will have. */
    val count: Int get() = kept.size

    /** How many more it takes. */
    val room: Int get() = (MAX_FILES_PER_DOCUMENT - count - coming).coerceAtLeast(0)
    val tooMany: Boolean get() = count > MAX_FILES_PER_DOCUMENT

    /** How many files were picked here and stay, those still [coming] too. */
    val pickedCount: Int get() = picked.size + coming

    /** How many of [pickedCount] the server has. */
    val sentCount: Int get() = picked.count { it.state is UploadState.Uploaded }

    /** Whether every picked file is on the server, so the form can be saved. */
    val ready: Boolean get() = sentCount == pickedCount

    /** How many of the document's files saving deletes for good. */
    val removedCount: Int get() = files.count { it is FormFile.Stored && it.removed }

    /** The files to save the document with, by their ids on the server, in their order. */
    val fileIds: List<String>
        get() =
            kept.mapNotNull { file ->
                when (file) {
                    is FormFile.Stored -> file.id
                    is FormFile.Picked -> (file.upload.state as? UploadState.Uploaded)?.fileId
                    is FormFile.Refused -> null
                }
            }

    /** The picked file the server stored as [fileId]. */
    fun uploadOf(fileId: String): Upload? = picked.find { (it.state as? UploadState.Uploaded)?.fileId == fileId }

    private fun FormFile.isKept(): Boolean =
        when (this) {
            is FormFile.Stored -> !removed
            is FormFile.Picked -> (upload.state as? UploadState.Failed)?.failure !is UploadFailure.TooLarge
            is FormFile.Refused -> false
        }
}
